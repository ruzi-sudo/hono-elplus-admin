import assert from "node:assert/strict";
import { test } from "node:test";
import { runBackgroundTask, drainBackgroundTasks } from "../../src/service/background-tasks";

test("drain waits for work, observes failure, and bounds stalled tasks", async t => {
  const errors = t.mock.method(console, "error", () => {});
  const events = t.mock.method(console, "log", () => {});
  let release!: () => void;
  let completed = false;
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });
  runBackgroundTask("test.failure", async () => {
    throw new Error("secret credential");
  });
  runBackgroundTask("test.pending", async () => {
    await gate;
    completed = true;
  });
  assert.equal(await drainBackgroundTasks(5), false);
  assert.equal(completed, false);
  release();
  assert.equal(await drainBackgroundTasks(), true);
  assert.equal(completed, true);
  assert.equal(await drainBackgroundTasks(), true);
  const failure = JSON.parse(String(errors.mock.calls[0].arguments[0]));
  assert.equal(failure.event, "test.failure");
  assert.ok(!JSON.stringify(failure).includes("secret"));
  assert.equal(
    JSON.parse(String(events.mock.calls[0].arguments[0])).event,
    "background.drain_timeout"
  );
});
