import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { executeTask, readQueueConfig, validateTask, enqueueTask } from "../src/index.ts";
import { exampleTasks } from "../src/tasks.ts";

test("queue configuration rejects unsafe URLs and resource limits", () => {
  assert.throws(() => readQueueConfig({ QUEUE_REDIS_URL: "https://example.com" }));
  assert.throws(() => readQueueConfig({}));
  assert.throws(() =>
    readQueueConfig({ QUEUE_REDIS_URL: "redis://localhost", WORKER_CONCURRENCY: "0" })
  );
  assert.equal(readQueueConfig({ QUEUE_REDIS_URL: "redis://localhost" }).WORKER_CONCURRENCY, 5);
});

test("unknown, prototype, malformed and oversized tasks fail validation", () => {
  for (const name of ["unknown", "constructor", "__proto__"])
    assert.throws(() => validateTask(exampleTasks, name, {}));
  assert.throws(() => validateTask(exampleTasks, "example.v1", { message: 1 }));
  assert.throws(() => validateTask(exampleTasks, "example.v1", { message: "a".repeat(70_000) }));
  assert.deepEqual(validateTask(exampleTasks, "example.v1", { message: "ok" }), { message: "ok" });
});

test("timeout signals cancellation and waits for handler completion", async () => {
  let finished = false;
  const tasks = {
    "slow.v1": {
      schema: z.object({}),
      run: async (_data: Record<string, unknown>, signal: AbortSignal) => {
        await new Promise<void>(resolve =>
          signal.addEventListener("abort", () => resolve(), { once: true })
        );
        finished = true;
      }
    }
  };
  await assert.rejects(executeTask(tasks, "slow.v1", {}, 10), /Task timeout/);
  assert.equal(finished, true);
});

test("invalid enqueue options fail before Redis access", async () => {
  const config = readQueueConfig({ QUEUE_REDIS_URL: "redis://localhost" });
  await assert.rejects(
    enqueueTask(null!, exampleTasks, "example.v1", { message: "ok" }, { delayMs: -1 }, config)
  );
  await assert.rejects(
    enqueueTask(null!, exampleTasks, "example.v1", { message: "ok" }, { attempts: 99 }, config)
  );
  await assert.rejects(
    enqueueTask(
      null!,
      exampleTasks,
      "example.v1",
      { message: "ok" },
      { jobId: "invalid:id" },
      config
    )
  );
});
