import assert from "node:assert/strict";
import { test } from "node:test";
import {
  boundaryViolation,
  importedSpecifiers,
  workspacePackages
} from "../../scripts/check-boundaries.ts";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

test("workspace ownership discovers new applications independently of their package names", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "workspace-owners-"));
  try {
    mkdirSync(path.join(directory, "apps/jobs"), { recursive: true });
    mkdirSync(path.join(directory, "packages/tools"), { recursive: true });
    writeFileSync(
      path.join(directory, "apps/jobs/package.json"),
      JSON.stringify({ name: "@hono-elplus-admin/task-runner" })
    );
    writeFileSync(
      path.join(directory, "packages/tools/package.json"),
      JSON.stringify({ name: "@example/tooling" })
    );
    const packages = workspacePackages(directory);
    assert.equal(packages.get("@hono-elplus-admin/task-runner"), "apps/jobs");
    assert.equal(packages.get("@example/tooling"), "packages/tools");
  } finally {
    rmSync(directory, { recursive: true });
  }
});

test("dependency boundaries reject named, relative and private imports", () => {
  assert.ok(boundaryViolation("apps/web/src/api.ts", "@hono-elplus-admin/db"));
  assert.ok(boundaryViolation("apps/web/src/api.ts", "@build/../../../packages/db/src/index"));
  assert.ok(boundaryViolation("apps/web/src/api.ts", "../../../packages/db/src/index.ts"));
  assert.ok(boundaryViolation("apps\\web\\src\\api.ts", "..\\..\\..\\packages\\db\\src\\index.ts"));
  assert.ok(boundaryViolation("apps/web/src/api.ts", "D:/private/packages/db/src/index.ts"));
  assert.ok(boundaryViolation("packages/shared/src/a.ts", "../../../apps/server/src/auth.ts"));
  assert.ok(boundaryViolation("apps/server/src/a.ts", "@hono-elplus-admin/shared/src/index.ts"));
  assert.equal(
    boundaryViolation("apps/server/src/a.ts", "@hono-elplus-admin/db/schema"),
    undefined
  );
  assert.equal(boundaryViolation("apps/web/src/a.ts", "@hono-elplus-admin/shared"), undefined);
  assert.equal(boundaryViolation("apps/web/src/a.ts", "./helper"), undefined);
});

test("parser checks import, re-export, dynamic imports and require without matching comments", () => {
  assert.deepEqual(
    importedSpecifiers(`
    // import x from "ignored";
    import type { X } from "one";
    export { y } from "two";
    const x = import("three");
    const y = require("four");
    type Db = import("five").Db;
    import db = require("six");
  `),
    ["one", "two", "three", "four", "five", "six"]
  );
});
