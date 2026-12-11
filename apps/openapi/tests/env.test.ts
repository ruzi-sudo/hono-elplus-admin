import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { openapiEnvSchema } from "../../../packages/shared/src/env/openapi.ts";

function loadEnv(input: Record<string, string>) {
  const source = readFileSync(new URL("../src/env.ts", import.meta.url), "utf8")
    .replace(/^import .*;\r?\n/gm, "")
    .replaceAll("import.meta.url", "moduleUrl")
    .replace(/^export /gm, "");
  return runInNewContext(stripTypeScriptTypes(source) + "\nopenapiEnv;", {
    loadWorkspaceEnv: () => null,
    openapiEnvSchema,
    fileURLToPath,
    moduleUrl: new URL("../src/env.ts", import.meta.url).href,
    URL,
    process: { env: input }
  });
}

test("OpenAPI startup fails on invalid explicit configuration and reports only paths", () => {
  assert.throws(
    () => loadEnv({ NODE_ENV: "test", OPENAPI_PORT: "private-invalid-port" }),
    error => {
      assert.match(String(error), /OPENAPI_PORT/);
      assert.doesNotMatch(String(error), /private-invalid-port/);
      return true;
    }
  );
});

test("OpenAPI startup preserves defaults and an empty deny-all key allowlist", () => {
  const env = loadEnv({});
  assert.equal(env.port, 8081);
  assert.deepEqual(Array.from(env.corsOrigins), []);
  assert.deepEqual(Array.from(env.apiKeys), []);
});
