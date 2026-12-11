import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { serverEnvSchema } from "../../../packages/shared/src/env/server.ts";
import { databaseEnvSchema } from "../../../packages/shared/src/env/database.ts";
import { readFile } from "node:fs/promises";

function loadEnv(input: Record<string, string>) {
  const source = readFileSync(new URL("../src/env.ts", import.meta.url), "utf8")
    .replace(/^import .*;\r?\n/gm, "")
    .replaceAll("import.meta.url", "moduleUrl")
    .replace(/^export /gm, "");
  return runInNewContext(stripTypeScriptTypes(source) + "\n({ env, maskConnectionUrl });", {
    loadWorkspaceEnv: () => null,
    serverEnvSchema,
    fileURLToPath,
    moduleUrl: new URL("../src/env.ts", import.meta.url).href,
    process: { env: input },
    URL
  });
}

test("server startup rejects malformed test configuration with field-only error messages", () => {
  assert.throws(
    () => loadEnv({ NODE_ENV: "test", PORT: "secret-value", BETTER_AUTH_SECRET: "short-secret" }),
    error => {
      assert.match(String(error), /PORT/);
      assert.match(String(error), /BETTER_AUTH_SECRET/);
      assert.doesNotMatch(String(error), /secret-value|short-secret/);
      return true;
    }
  );
});

test("server startup consumers receive validated configuration and logs mask Redis credentials", () => {
  const { env, maskConnectionUrl } = loadEnv({
    BETTER_AUTH_SECRET: "test-secret-with-at-least-32-characters",
    PORT: "1234"
  });
  assert.equal(env.PORT, 1234);
  assert.equal(
    maskConnectionUrl("rediss://secret-user:secret-password@localhost:6379/0?token=private"),
    "rediss://localhost:6379"
  );
});

test("Better Auth trusts forwarded host and protocol only when TRUST_PROXY is enabled", async () => {
  const source = await readFile(new URL("../src/auth.ts", import.meta.url), "utf8");
  assert.match(source, /trustedProxyHeaders:\s*env\.TRUST_PROXY/);
});

function loadDrizzle(input: Record<string, string>) {
  const source = readFileSync(new URL("../drizzle.config.ts", import.meta.url), "utf8")
    .replace(/^import .*;\r?\n/gm, "")
    .replaceAll("import.meta.url", "moduleUrl")
    .replace("export default", "const config =");
  let appDir: string | undefined;
  const config = runInNewContext(stripTypeScriptTypes(source) + "\nconfig;", {
    loadWorkspaceEnv: (dir: string) => {
      appDir = dir;
      return null;
    },
    databaseEnvSchema,
    fileURLToPath,
    moduleUrl: new URL("../drizzle.config.ts", import.meta.url).href,
    process: { env: input },
    URL
  });
  return { config, appDir };
}

test("Drizzle loads only the server directory and needs database fields without auth secrets", () => {
  const { config, appDir } = loadDrizzle({ NODE_ENV: "production", DB_PORT: "3307" });
  assert.equal(appDir, fileURLToPath(new URL("../", import.meta.url)));
  assert.equal(config.dbCredentials.port, 3307);
  assert.equal(config.dbCredentials.database, "hono_elplus_admin");
});

test("Drizzle rejects invalid database fields with no sensitive values in the error", () => {
  assert.throws(
    () => loadDrizzle({ DB_PORT: "private-invalid-port" }),
    error => {
      assert.match(String(error), /DB_PORT/);
      assert.doesNotMatch(String(error), /private-invalid-port/);
      return true;
    }
  );
});
