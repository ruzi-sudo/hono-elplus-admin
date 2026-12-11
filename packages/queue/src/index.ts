import { Queue, Worker, UnrecoverableError, type Job } from "bullmq";
import { z } from "zod";

const queueConfigSchema = z.object({
  QUEUE_REDIS_URL: z
    .string()
    .url()
    .refine(value => {
      const url = new URL(value);
      return ["redis:", "rediss:"].includes(url.protocol) && !!url.hostname;
    }),
  QUEUE_PREFIX: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,100}$/)
    .default("hono-elplus-admin"),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(5),
  WORKER_TASK_TIMEOUT_MS: z.coerce.number().int().min(100).max(300_000).default(30_000),
  WORKER_SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(100).max(300_000).default(15_000),
  QUEUE_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(3),
  QUEUE_MAX_DELAY_MS: z.coerce.number().int().min(0).max(86_400_000).default(86_400_000)
});

/** Serializable job data, validated against the registered task schema. */
export type TaskPayload = Record<string, unknown>;
/** Handlers must honor cancellation and make business side effects idempotent. */
export type TaskHandler = (payload: TaskPayload, signal: AbortSignal) => Promise<void>;
/** A versioned task owns its payload schema and execution behavior. */
export type TaskDefinition = { schema: z.ZodType<TaskPayload>; run: TaskHandler };
/** Explicit allowlist; task names should include a schema version. */
export type TaskRegistry = Readonly<Record<string, TaskDefinition>>;

/** Validate both producer input and persisted jobs without disclosing payloads. */
export function validateTask(registry: TaskRegistry, name: string, payload: unknown): TaskPayload {
  if (!/^[a-z][a-z0-9.-]{0,99}$/.test(name) || !Object.hasOwn(registry, name))
    throw new UnrecoverableError("Unknown task");
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(payload);
  } catch {
    throw new UnrecoverableError("Invalid task payload");
  }
  if (!serialized || Buffer.byteLength(serialized, "utf8") > 65_536)
    throw new UnrecoverableError("Invalid task payload size");
  const parsed = registry[name].schema.safeParse(payload);
  if (!parsed.success) throw new UnrecoverableError("Invalid task payload");
  return parsed.data;
}

/** Await cooperative cancellation before allowing retry; never overlap a timed-out handler. */
export async function executeTask(
  registry: TaskRegistry,
  name: string,
  payload: unknown,
  timeoutMs: number
): Promise<void> {
  const data = validateTask(registry, name, payload);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("Task timeout")), timeoutMs);
  try {
    await registry[name].run(data, controller.signal);
    controller.signal.throwIfAborted();
  } finally {
    clearTimeout(timer);
  }
}

/** Parse and validate queue configuration at the process boundary. */
export function readQueueConfig(source: NodeJS.ProcessEnv = process.env) {
  const result = queueConfigSchema.safeParse(source);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map(issue => issue.path.join(".")))];
    throw new Error(`[env] Invalid queue environment fields: ${fields.join(", ")}`);
  }
  return result.data;
}

/** Translate a reviewed Redis URL into ioredis options; never silently use localhost. */
function redisConnection(config: ReturnType<typeof readQueueConfig>) {
  const url = new URL(config.QUEUE_REDIS_URL);
  const db = url.pathname.slice(1);
  if (db && !/^\d+$/.test(db)) throw new Error("Invalid queue Redis database");
  return {
    host: url.hostname.replace(/^\[|\]$/g, ""),
    port: url.port ? Number(url.port) : 6379,
    username: url.username ? decodeURIComponent(url.username) : undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
    db: db ? Number(db) : 0,
    ...(url.protocol === "rediss:" ? { tls: {} } : {}),
    connectTimeout: 5000
  };
}

/** Create a queue with a stable namespace shared by producers and workers. */
export function createTaskQueue(name: string, config = readQueueConfig()): Queue<TaskPayload> {
  if (!/^[a-z][a-z0-9-]{0,63}$/.test(name)) throw new Error("Invalid task queue name");
  return new Queue<TaskPayload>(name, {
    connection: { ...redisConnection(config), maxRetriesPerRequest: 1 },
    prefix: config.QUEUE_PREFIX,
    defaultJobOptions: {
      attempts: config.QUEUE_MAX_ATTEMPTS,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: { count: 1000 },
      removeOnFail: { count: 1000 }
    }
  });
}

/** Add one bounded task. A supplied jobId is the caller's idempotency key. */
export async function enqueueTask(
  queue: Queue<TaskPayload>,
  registry: TaskRegistry,
  name: string,
  payload: TaskPayload,
  options: { jobId?: string; delayMs?: number; attempts?: number } = {},
  config = readQueueConfig()
): Promise<Job<TaskPayload>> {
  const delayMs = options.delayMs ?? 0;
  if (!Number.isInteger(delayMs) || delayMs < 0 || delayMs > config.QUEUE_MAX_DELAY_MS)
    throw new Error("Invalid task delay");
  const attempts = options.attempts ?? config.QUEUE_MAX_ATTEMPTS;
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > config.QUEUE_MAX_ATTEMPTS)
    throw new Error("Invalid task attempts");
  if (options.jobId !== undefined && !/^[a-zA-Z0-9_-]{1,200}$/.test(options.jobId))
    throw new Error("Invalid task jobId");
  const data = validateTask(registry, name, payload);
  return queue.add(name, data, { jobId: options.jobId, delay: delayMs, attempts });
}

/** Start a worker for a queue and apply one execution timeout per job. */
export function createTaskWorker(
  name: string,
  registry: TaskRegistry,
  config = readQueueConfig()
): Worker<TaskPayload> {
  if (!/^[a-z][a-z0-9-]{0,63}$/.test(name)) throw new Error("Invalid task queue name");
  return new Worker<TaskPayload>(
    name,
    job => executeTask(registry, job.name, job.data, config.WORKER_TASK_TIMEOUT_MS),
    {
      connection: { ...redisConnection(config), maxRetriesPerRequest: null },
      prefix: config.QUEUE_PREFIX,
      concurrency: config.WORKER_CONCURRENCY
    }
  );
}

/** Register an idempotently named UTC cron schedule; missed runs are not backfilled. */
export async function scheduleTask(
  queue: Queue<TaskPayload>,
  registry: TaskRegistry,
  name: string,
  payload: TaskPayload,
  scheduleId: string,
  pattern: string
): Promise<void> {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(scheduleId)) throw new Error("Invalid schedule ID");
  const data = validateTask(registry, name, payload);
  await queue.upsertJobScheduler(scheduleId, { pattern, tz: "UTC" }, { name, data });
}

/** Close queue resources without deleting pending tasks. */
export async function closeTaskResources(resources: Array<Queue | Worker>): Promise<void> {
  for (const resource of resources) await resource.close();
}
