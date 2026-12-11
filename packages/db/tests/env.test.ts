import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { databaseEnvSchema } from "../../shared/src/env/database.ts";

function loadDatabase(input: Record<string, string>) {
  let poolOptions: unknown;
  const source = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8")
    .replace(/^import .*;\r?\n/gm, "")
    .replace(/^export /gm, "");
  const database = runInNewContext(stripTypeScriptTypes(source) + "\n({ getDb, closePool });", {
    databaseEnvSchema,
    process: { env: input },
    schema: {},
    mysql: {
      createPool: (options: unknown) => {
        poolOptions = options;
        return {};
      }
    },
    drizzle: () => ({})
  });
  return { database, options: () => poolOptions };
}

test("invalid database configuration fails before creating a pool without exposing values", async () => {
  const { database, options } = loadDatabase({
    DB_PORT: "private-invalid-port",
    DB_PASSWORD: "private-password"
  });
  await assert.rejects(database.getDb(), (error: unknown) => {
    assert.match(String(error), /DB_PORT/);
    assert.doesNotMatch(String(error), /private-invalid-port|private-password/);
    return true;
  });
  assert.equal(options(), undefined);
});

test("database configuration is validated when acquiring the pool after environment loading", async () => {
  const input = { DB_PORT: "invalid" };
  const { database, options } = loadDatabase(input);
  input.DB_PORT = "3307";
  await database.getDb();
  assert.equal((options() as { port: number }).port, 3307);
  assert.equal((options() as { queueLimit: number }).queueLimit, 100);
  assert.equal((options() as { connectTimeout: number }).connectTimeout, 5000);
});
