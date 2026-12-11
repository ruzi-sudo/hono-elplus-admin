import {
  closeTaskResources,
  createTaskQueue,
  createTaskWorker,
  readQueueConfig
} from "@hono-elplus-admin/queue";
import { exampleTasks } from "@hono-elplus-admin/queue/tasks";
import { logEvent } from "@hono-elplus-admin/shared";

/** Start the shared task consumer without owning process signals or loading environment files. */
export async function startWorkerRuntime() {
  const config = readQueueConfig();
  const queue = createTaskQueue("default", config);
  const worker = createTaskWorker("default", exampleTasks, config);
  worker.on("error", () => logEvent("worker", "connection.error", "error"));
  queue.on("error", () => logEvent("worker", "queue.error", "error"));
  worker.on("failed", (job, error) =>
    logEvent("worker", "task.failed", "error", {
      taskName: job?.name,
      jobId: job?.id,
      attemptsMade: job?.attemptsMade,
      errorType: error.name
    })
  );
  let timer: ReturnType<typeof setTimeout>;
  try {
    await Promise.race([
      Promise.all([queue.waitUntilReady(), worker.waitUntilReady()]),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Worker startup timeout")), 6000);
      })
    ]);
    await queue.upsertJobScheduler(
      "example-heartbeat-v1",
      { pattern: "0 * * * *", tz: "UTC" },
      { name: "example.v1", data: { message: "scheduled heartbeat" } }
    );
  } catch {
    await Promise.allSettled([worker.close(true), queue.close()]);
    throw new Error("Worker startup failed");
  } finally {
    clearTimeout(timer!);
  }
  return {
    config,
    ready: async () => {
      if (!worker.isRunning() || (await (await queue.client).ping()) !== "PONG")
        throw new Error("Worker unavailable");
    },
    close: async () => {
      await closeTaskResources([worker, queue]);
    }
  };
}
