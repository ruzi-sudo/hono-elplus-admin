import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build, createServer, loadEnv, normalizePath, resolveConfig } from "vite";

/** Native Vite env loading keeps application modes and private configuration isolated. */
test("Web uses native Vite precedence without exposing private values", async () => {
  const directory = mkdtempSync(join(tmpdir(), "web-env-"));
  const web = join(directory, "web");
  const original = { ...process.env };
  try {
    for (const key of Object.keys(process.env)) {
      if (key.startsWith("VITE_") || key === "API_PROXY_TARGET") delete process.env[key];
    }
    mkdirSync(web);
    writeFileSync(join(directory, ".env"), "VITE_ROOT_LEAK=unexpected\n");
    writeFileSync(
      join(web, ".env"),
      "VITE_VALUE=base\nVITE_BASE=base\nDB_PASSWORD=private-value\nAPI_PROXY_TARGET=http://127.0.0.1:9099\n"
    );
    writeFileSync(join(web, ".env.local"), "VITE_VALUE=local\n");
    writeFileSync(join(web, ".env.development"), "VITE_VALUE=development\n");
    writeFileSync(join(web, ".env.development.local"), "VITE_VALUE=development-local\n");
    writeFileSync(join(web, ".env.staging"), "VITE_VALUE=staging\n");
    assert.equal(loadEnv("development", web).VITE_VALUE, "development-local");
    assert.equal(loadEnv("staging", web).VITE_VALUE, "staging");
    assert.equal(loadEnv("production", web).VITE_VALUE, "local");
    assert.equal(process.env.VITE_VALUE, undefined);
    process.env.VITE_VALUE = "process";
    const values = loadEnv("development", web, ["VITE_", "API_PROXY_TARGET"]);
    assert.equal(values.VITE_VALUE, "process");
    assert.equal(values.VITE_BASE, "base");
    assert.equal(values.VITE_ROOT_LEAK, undefined);
    assert.equal(values.DB_PASSWORD, undefined);
    assert.equal(values.API_PROXY_TARGET, "http://127.0.0.1:9099");
    assert.equal(process.env.VITE_BASE, undefined);
    assert.equal(process.env.API_PROXY_TARGET, undefined);

    const config = { configFile: false as const, root: web, mode: "development" };
    const resolved = await resolveConfig(config, "build");
    assert.equal(resolved.envDir, normalizePath(web));
    assert.equal(resolved.env.VITE_VALUE, "process");
    assert.equal(resolved.env.API_PROXY_TARGET, undefined);
    assert.equal(resolved.env.DB_PASSWORD, undefined);
    writeFileSync(join(web, "index.html"), '<script type="module" src="/entry.js"></script>');
    writeFileSync(join(web, "entry.js"), "console.log(import.meta.env)");
    const server = await createServer({
      ...config,
      logLevel: "silent",
      server: { middlewareMode: true },
      optimizeDeps: { noDiscovery: true }
    });
    try {
      const transformed = await server.transformRequest("/entry.js");
      assert.match(transformed.code, /process/);
      assert.doesNotMatch(transformed.code, /private-value|9099|API_PROXY_TARGET|DB_PASSWORD/);
    } finally {
      await server.close();
    }
    const result = await build({ ...config, logLevel: "silent", build: { write: false } });
    assert.ok(!Array.isArray(result) && "output" in result);
    const code = result.output
      .filter(item => item.type === "chunk")
      .map(item => item.code)
      .join("\n");
    assert.match(code, /process/);
    assert.match(code, /base/);
    assert.doesNotMatch(code, /private-value|9099|VITE_ROOT_LEAK|API_PROXY_TARGET|DB_PASSWORD/);

    process.env.API_PROXY_TARGET = "http://127.0.0.1:7070";
    const application = await resolveConfig(
      {
        configFile: fileURLToPath(new URL("../../vite.config.ts", import.meta.url)),
        logLevel: "silent"
      },
      "serve"
    );
    assert.equal(
      application.envDir,
      normalizePath(fileURLToPath(new URL("../../", import.meta.url))).replace(/\/$/, "")
    );
    assert.equal(
      (application.server.proxy["/api"] as { target: string }).target,
      "http://127.0.0.1:7070"
    );
    assert.equal(application.env.API_PROXY_TARGET, undefined);
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in original)) delete process.env[key];
    Object.assign(process.env, original);
    rmSync(directory, { recursive: true, force: true });
  }
});
