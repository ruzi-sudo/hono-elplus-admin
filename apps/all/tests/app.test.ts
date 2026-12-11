import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Hono } from "hono";
import { createCombinedApp } from "../src/app.ts";

test("combined host isolates APIs and restricts SPA fallback", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "combined-app-"));
  try {
    await writeFile(path.join(root, "index.html"), "<html>app</html>");
    await writeFile(path.join(root, ".env"), "not-public");
    const management = new Hono().get("/api/health", c => c.json({ service: "server" }));
    const openapi = new Hono().get("/v1/health", c => c.json({ service: "openapi" }));
    const app = createCombinedApp({
      management,
      openapi,
      staticRoot: root,
      readiness: async () => {}
    });
    assert.deepEqual(await (await app.request("/api/health")).json(), { service: "server" });
    assert.deepEqual(await (await app.request("/openapi/v1/health")).json(), {
      service: "openapi"
    });
    const navigation = { headers: { accept: "text/html" } };
    for (const url of [
      "/api/missing",
      "/openapi/missing",
      "/static/missing.js",
      "/missing.js",
      "/.env",
      "/%2eenv"
    ])
      assert.equal((await app.request(url, navigation)).status, 404, url);
    assert.equal(
      await (await app.request("/settings/users", navigation)).text(),
      "<html>app</html>"
    );
    assert.equal((await app.request("/ready")).status, 200);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("combined readiness fails closed", async () => {
  const app = createCombinedApp({
    management: new Hono(),
    openapi: new Hono(),
    staticRoot: ".",
    readiness: async () => {
      throw new Error("private dependency details");
    }
  });
  const response = await app.request("/ready");
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: "unavailable" });
});
