import assert from "node:assert/strict";
import { test } from "node:test";

test("every actual endpoint has a policy and protected endpoints reject anonymous callers", async t => {
  t.mock.method(console, "log", () => {});
  t.mock.method(console, "warn", () => {});
  t.mock.method(console, "error", () => {});
  Object.assign(process.env, {
    NODE_ENV: "test",
    BETTER_AUTH_SECRET: "route-policy-test-only-not-runtime-secret-123456",
    DB_HOST: "127.0.0.1",
    DB_PORT: "1",
    DB_NAME: "route_policy",
    DB_USER: "unused",
    DB_PASSWORD: "unused",
    REDIS_URL: "redis://127.0.0.1:1",
    ENABLE_REDIS_EXPIRATION_LISTENER: "false"
  });
  try {
    const { app, middlewareRoutes } = await import("../../src/routes/app.route");
    const { assertRoutePolicies, permissionRoutes } =
      await import("../../src/routes/access-policy");
    assert.doesNotThrow(() => assertRoutePolicies(app.routes, middlewareRoutes));
    assert.throws(
      () => assertRoutePolicies([...app.routes, { method: "ALL", path: "/api/unclassified" }]),
      /Method-wide routes/
    );
    assert.throws(
      () =>
        assertRoutePolicies(
          [...app.routes, { method: "POST", path: "/api/unclassified" }],
          middlewareRoutes
        ),
      /Missing route access policy/
    );
    assert.throws(
      () =>
        assertRoutePolicies(
          app.routes.filter(route => route.path !== "/api/user"),
          middlewareRoutes
        ),
      /Stale route access policy/
    );
    for (const key of permissionRoutes) {
      const [method, url] = key.split(" ");
      const response = await app.request(url, { method });
      assert.equal(response.status, 401, key);
      assert.equal((await response.json()).code, 10002, key);
    }
    assert.equal((await app.request("/api/not-found")).status, 404);
    assert.equal((await app.request("/api/health")).status, 200);
    assert.equal((await app.request("/api/docs/openapi.json")).status, 200);
    const docs = await app.request("/api/docs");
    assert.equal(docs.status, 200);
    const docsHtml = await docs.text();
    assert.match(docsHtml, /Hono ElPlus Admin/);
    assert.match(docsHtml, /Better Auth Bearer Token/);
    assert.equal((await app.request("/api/user/create", { method: "HEAD" })).status, 404);
    const { Hono } = await import("hono");
    const wildcard = new Hono().basePath("/api");
    wildcard.all("/*", c => c.json({ exposed: true }));
    assert.throws(
      () => assertRoutePolicies([...app.routes, ...wildcard.routes], middlewareRoutes),
      /Method-wide routes/
    );
  } finally {
    const { drainBackgroundTasks } = await import("../../src/service/background-tasks");
    const { closePool } = await import("@hono-elplus-admin/db");
    await drainBackgroundTasks();
    await closePool();
  }
});
