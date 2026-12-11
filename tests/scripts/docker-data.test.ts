import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { prepareDockerData, resetDockerData } from "../../scripts/docker-data.ts";

test("Docker data setup preserves migrated data and refuses empty bind directories with legacy volumes", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "docker-data-"));
  try {
    prepareDockerData(root, ["unrelated_mysql_data"]);
    fs.rmSync(path.join(root, ".local"), { recursive: true, force: true });
    assert.throws(
      () => prepareDockerData(root, ["current_hono_elplus_admin_mysql_data"]),
      /migrate/
    );
    assert.equal(fs.existsSync(path.join(root, ".local")), false);
    prepareDockerData(root, []);
    const marker = path.join(root, ".local/docker/mysql/marker");
    fs.writeFileSync(marker, "existing");
    fs.writeFileSync(path.join(root, ".local/docker/mysql/ibdata1"), "fixture");
    assert.doesNotThrow(() => prepareDockerData(root, ["current_hono_elplus_admin_mysql_data"]));
    assert.equal(fs.readFileSync(marker, "utf8"), "existing");
    fs.writeFileSync(path.join(root, ".local/setup-state.json"), "preserve");
    assert.throws(() => resetDockerData(root, false), /confirm-delete-data/);
    assert.equal(fs.existsSync(marker), true);
    resetDockerData(root, true);
    assert.equal(fs.existsSync(marker), false);
    assert.equal(fs.existsSync(path.join(root, ".local/setup-state.json")), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("Docker data setup and reset reject linked directories", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "docker-link-"));
  const external = fs.mkdtempSync(path.join(os.tmpdir(), "docker-external-"));
  try {
    fs.writeFileSync(path.join(external, "marker"), "preserve");
    fs.symlinkSync(
      external,
      path.join(root, ".local"),
      process.platform === "win32" ? "junction" : "dir"
    );
    assert.throws(() => prepareDockerData(root, []), /real directory/);
    assert.throws(() => resetDockerData(root, true), /real directory/);
    assert.equal(fs.readFileSync(path.join(external, "marker"), "utf8"), "preserve");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(external, { recursive: true, force: true });
  }
});
