import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import * as schema from "@hono-elplus-admin/db/schema";

const require = createRequire(import.meta.url);
const { generateMySQLDrizzleJson, generateMySQLMigration } = require("drizzle-kit/api");
const snapshot = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../drizzle/meta/${name}_snapshot.json`, import.meta.url), "utf8")
  );

test("recovered migration snapshot records only the applied avatar drop", async () => {
  const previous = snapshot("0001");
  const current = snapshot("0002");
  assert.equal(current.prevId, previous.id);
  assert.deepEqual(await generateMySQLMigration(previous, current), [
    "ALTER TABLE `sys_users` DROP COLUMN `avatar`;"
  ]);
});

test("future Drizzle generation does not repeat the applied avatar drop", async () => {
  const previous = snapshot("0002");
  const current = await generateMySQLDrizzleJson(schema, previous.id);
  const statements: string[] = await generateMySQLMigration(previous, current);
  assert.ok(statements.every(statement => !/DROP COLUMN|avatar/i.test(statement)));
});

test("database time defaults are SQL expressions, independent of schema import time", async () => {
  const current = await generateMySQLDrizzleJson(schema);
  for (const table of Object.values(current.tables) as any[]) {
    for (const column of Object.values(table.columns) as any[]) {
      if (
        ["created_at", "updated_at", "login_time"].includes(column.name) &&
        column.default !== undefined
      ) {
        assert.equal(column.default, "(CURRENT_TIMESTAMP)", `${table.name}.${column.name}`);
      }
    }
  }
  for (const [table, index] of [
    ["sys_configs", "idx_configs_key"],
    ["sys_roles", "idx_roles_code"],
    ["sys_users", "idx_users_username"]
  ]) {
    assert.equal(current.tables[table].indexes[index].isUnique, false);
    assert.equal(Object.keys(current.tables[table].uniqueConstraints).length, 1);
  }
});
