import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { QueueEvents } from "bullmq";
import { z } from "zod";
import {
  createTaskQueue,
  createTaskWorker,
  enqueueTask,
  readQueueConfig,
  scheduleTask,
  type TaskRegistry
} from "../../src/index.ts";

test(
  "isolated Redis: delay, retry, deduplication and stable schedules",
  { timeout: 90_000 },
  async () => {
    const container = `queue-test-${randomUUID()}`;
    let queue: ReturnType<typeof createTaskQueue> | undefined;
    let worker: ReturnType<typeof createTaskWorker> | undefined;
    let events: QueueEvents | undefined;
    try {
      execFileSync(
        "docker",
        [
          "run",
          "-d",
          "--name",
          container,
          "-p",
          "127.0.0.1::6379",
          "redis:8.12.2-alpine3.23",
          "redis-server",
          "--appendonly",
          "yes"
        ],
        { stdio: "pipe" }
      );
      const port = execFileSync("docker", ["port", container, "6379/tcp"], { encoding: "utf8" })
        .trim()
        .split(":")
        .at(-1)!;
      const config = readQueueConfig({
        QUEUE_REDIS_URL: `redis://127.0.0.1:${port}/2`,
        QUEUE_PREFIX: `test-${randomUUID()}`
      });
      let attempts = 0;
      const tasks: TaskRegistry = {
        "retry.v1": {
          schema: z.object({}),
          run: async () => {
            if (++attempts < 2) throw new Error("Retry example");
          }
        },
        "example.v1": { schema: z.object({}), run: async () => {} }
      };
      queue = createTaskQueue("default", config);
      events = new QueueEvents("default", {
        connection: { host: "127.0.0.1", port: Number(port), db: 2 },
        prefix: config.QUEUE_PREFIX
      });
      events.on("error", () => {});
      await events.waitUntilReady();
      const delayed = await enqueueTask(
        queue,
        tasks,
        "example.v1",
        {},
        { jobId: "dedup", delayMs: 200 },
        config
      );
      const duplicate = await enqueueTask(
        queue,
        tasks,
        "example.v1",
        {},
        { jobId: "dedup", delayMs: 200 },
        config
      );
      assert.equal(duplicate.id, delayed.id);
      const started = Date.now();
      worker = createTaskWorker("default", tasks, config);
      worker.on("error", () => {});
      await delayed.waitUntilFinished(events, 10_000);
      assert.ok(Date.now() - started >= 100);
      const retry = await enqueueTask(queue, tasks, "retry.v1", {}, {}, config);
      await retry.waitUntilFinished(events, 10_000);
      assert.equal(attempts, 2);
      await scheduleTask(queue, tasks, "example.v1", {}, "hourly", "0 * * * *");
      await scheduleTask(queue, tasks, "example.v1", {}, "hourly", "0 * * * *");
      assert.equal((await queue.getJobSchedulers()).length, 1);
      await queue.removeJobScheduler("hourly");
      const unknown = await queue.add("unknown.v1", {});
      await assert.rejects(unknown.waitUntilFinished(events, 10_000), /Unknown task/);
      assert.equal(await unknown.getState(), "failed");
    } finally {
      await worker?.close();
      await events?.close();
      await queue?.close();
      execFileSync("docker", ["rm", "-f", container], { stdio: "pipe" });
    }
  }
);
