import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { collectTurboLogs } from "../../scripts/turbo-logs.ts";

test("Turbo package logs are moved under local logs while unrelated files stay untouched", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "turbo-logs-"));
  const logDirectory = path.join(root, ".local/turbo/logs");
  const taskDirectory = path.join(root, "apps/server/.turbo");
  try {
    fs.mkdirSync(taskDirectory, { recursive: true });
    fs.writeFileSync(path.join(taskDirectory, "turbo-build.log"), "task output");
    fs.writeFileSync(path.join(taskDirectory, "keep.txt"), "keep");

    collectTurboLogs(root, logDirectory, "run-1");

    assert.equal(
      fs.readFileSync(path.join(logDirectory, "tasks/apps-server/run-1-turbo-build.log"), "utf8"),
      "task output"
    );
    assert.equal(fs.readFileSync(path.join(taskDirectory, "keep.txt"), "utf8"), "keep");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
