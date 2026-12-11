import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("root Turbo runner writes structured logs under .local", () => {
  const root = process.cwd();
  const logDirectory = path.join(root, ".local", "turbo", "logs");
  const before = new Set(fs.existsSync(logDirectory) ? fs.readdirSync(logDirectory) : []);
  const result = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "scripts/turbo-run.ts", "run", "build", "--dry-run=json"],
    { cwd: root, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }
  );

  assert.equal(result.status, 0, result.stderr);
  const created = fs
    .readdirSync(logDirectory, { withFileTypes: true })
    .filter(entry => entry.isFile() && !before.has(entry.name))
    .map(entry => entry.name);
  assert.equal(created.length, 1);
  assert.match(created[0], /^run-.*\.json$/);
  assert.equal(fs.existsSync(path.join(root, ".turbo")), false);
});
