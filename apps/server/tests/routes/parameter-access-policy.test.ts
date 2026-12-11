import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { Hono } from "hono";
import { matchedRoutes } from "hono/route";

async function isolatedModule(file: string, prelude: string) {
  const source = await readFile(new URL(file, import.meta.url), "utf8");
  return import(
    `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(prelude + source.replace(/^import[\s\S]*?;\r?\n/gm, ""))).toString("base64")}`
  );
}

test("registered parameter routes enforce authentication and template permissions before handlers", async () => {
  let allowed = false;
  let handlerCalls = 0;
  const checked: Array<{ method: string; path: string }> = [];
  const key = `parameterPolicy${crypto.randomUUID().replaceAll("-", "")}`;
  const dependencies = {
    matchedRoutes,
    authMiddleware: async (c: any, next: () => Promise<void>) => {
      if (!c.req.header("authorization")) {
        c.res = c.json({ code: 10002 }, 401);
        return;
      }
      c.set("user", { userId: 7, roles: ["reader"] });
      await next();
    },
    getAuthenticatedUser: (c: any) => c.get("user"),
    getDb: async () => {
      const query: any = {
        select: () => query,
        from: () => query,
        innerJoin: () => query,
        where: (conditions: Array<[string, unknown]>) => {
          checked.push({
            method: conditions.find(([column]) => column === "method")![1] as string,
            path: conditions.find(([column]) => column === "path")![1] as string
          });
          return query;
        },
        limit: async () => (allowed ? [{ id: 1 }] : [])
      };
      return query;
    }
  };
  (globalThis as any)[key] = dependencies;
  try {
    const rbac = await isolatedModule(
      "../../src/middlewares/rbac.ts",
      `
      const { getDb, getAuthenticatedUser } = globalThis[${JSON.stringify(key)}];
      const eq = (column, value) => [column, value]; const and = (...args) => args;
      const sysApiPermissions = { method: 'method', path: 'path' };
      const sysPages = {}; const sysRoleApiPermissions = {}; const sysRolePages = {};
      const sysRoles = {}; const sysUserRoles = {};
      class ForbiddenException extends Error { status = 403; }
    `
    );
    Object.assign(dependencies, { requireApiPermission: rbac.requireApiPermission });
    const policy = await isolatedModule(
      "../../src/routes/access-policy.ts",
      `
      const { matchedRoutes, authMiddleware, requireApiPermission } = globalThis[${JSON.stringify(key)}];
    `
    );
    policy.permissionRoutes.clear();
    policy.publicRoutes.clear();
    policy.permissionRoutes.add("GET /api/orders/:id");
    policy.permissionRoutes.add("GET /api/orders/search");
    policy.publicRoutes.add("GET /api/health");
    const app = new Hono().basePath("/api");
    app.use("*", policy.accessPolicyMiddleware);
    const middlewareRoutes = app.routes.slice();
    app.onError((error: any, c) => c.json({ error: "denied" }, error.status ?? 500));
    app.get("/orders/search", c => {
      handlerCalls++;
      return c.json({ search: true });
    });
    app.get("/orders/:id", c => {
      handlerCalls++;
      return c.json({ id: c.req.param("id") });
    });
    app.get("/health", c => c.json({ ok: true }));
    assert.doesNotThrow(() => policy.assertRoutePolicies(app.routes, middlewareRoutes));
    const unclassified = new Hono().basePath("/api");
    unclassified.use("*", policy.accessPolicyMiddleware);
    unclassified.get("/unclassified", c => c.text("must not run"));
    assert.equal((await app.request("/api/orders/42")).status, 401);
    assert.equal((await app.request("/api/orders/search")).status, 401);
    assert.equal(handlerCalls, 0);
    const headers = { authorization: "Bearer test-only" };
    assert.equal((await app.request("/api/orders/42", { headers })).status, 403);
    assert.equal((await app.request("/api/orders/search", { headers })).status, 403);
    assert.equal(handlerCalls, 0);
    assert.ok(checked.some(item => item.method === "GET" && item.path === "/orders/:id"));
    allowed = true;
    const response = await app.request("/api/orders/42", { headers });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { id: "42" });
    assert.equal((await app.request("/api/orders/42", { method: "HEAD", headers })).status, 200);
    assert.deepEqual(checked.at(-1), { method: "GET", path: "/orders/:id" });
    assert.equal((await app.request("/api/orders/search", { headers })).status, 200);
    assert.ok(checked.some(item => item.path === "/orders/search"));
    assert.equal((await app.request("/api/health")).status, 200);
    assert.equal((await app.request("/api/missing")).status, 404);
    assert.equal((await app.request("/api/orders/42", { method: "POST" })).status, 404);
    const extra = new Hono().get("/api/unclassified", c => c.text("must not run"));
    assert.throws(
      () => policy.assertRoutePolicies([...app.routes, ...extra.routes], middlewareRoutes),
      /Missing route/
    );
    assert.equal((await unclassified.request("/api/unclassified")).status, 404);
    const wildcard = new Hono().get("/api/files/*", c => c.text("must not run"));
    assert.throws(
      () => policy.assertRoutePolicies([...app.routes, ...wildcard.routes], middlewareRoutes),
      /Wildcard business/
    );
    const all = new Hono().all("/api/all", c => c.text("must not run"));
    assert.throws(
      () => policy.assertRoutePolicies([...app.routes, ...all.routes], middlewareRoutes),
      /Method-wide routes/
    );
  } finally {
    delete (globalThis as any)[key];
  }
});
