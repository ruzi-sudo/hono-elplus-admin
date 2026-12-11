import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";

test("auth dependency failures are 503; disabled accounts remain unauthorized", async () => {
  let failure = true;
  let status = 1;
  let nextCalled = false;
  const source = await readFile(new URL("../../src/middlewares/auth.ts", import.meta.url), "utf8");
  const key = `authTest${crypto.randomUUID().replaceAll("-", "")}`;
  (globalThis as any)[key] = {
    getAuth: async () => {
      if (failure) throw new Error("database password");
      return {
        api: {
          getSession: async () => ({
            user: { id: "auth-user", legacyUserId: 1 },
            session: { id: "session" }
          })
        }
      };
    },
    getDb: async () => ({
      select: () => ({
        from: () => ({
          where: () => ({ limit: async () => [{ id: 1, username: "admin", status }] }),
          innerJoin: () => ({ where: () => ({ orderBy: async () => [{ code: "reader" }] }) })
        })
      })
    })
  };
  const prelude = `
    const { getAuth, getDb } = globalThis[${JSON.stringify(key)}];
    const isAccessTokenOnline = async () => true;
    const and = (...args) => args; const eq = and; const asc = and;
    const sysUsers = {}; const sysRoles = {}; const sysUserRoles = {};
    class ApiException extends Error {
      constructor(code, status, options) { super(options.message); this.code = code; this.status = status; }
    }
    class ServiceUnavailableException extends ApiException {
      constructor(message) { super(503, 503, { message }); }
    }
    class UnauthorizedException extends ApiException {
      constructor(message = 'Unauthorized') { super(10002, 401, { message }); }
    }
  `;
  const isolated = source.replace(/^import [\s\S]*?;\r?\n/gm, "");
  const module = await import(
    `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(prelude + isolated)).toString("base64")}`
  );
  delete (globalThis as any)[key];
  const context: any = {
    req: { header: () => "Bearer token", raw: new Request("http://localhost") },
    set: (contextKey: string, value: unknown) => {
      context[contextKey] = value;
    }
  };
  const next = async () => {
    nextCalled = true;
  };
  await assert.rejects(module.authMiddleware(context, next), { code: 503, status: 503 });
  assert.equal(nextCalled, false);
  failure = false;
  status = 0;
  await assert.rejects(module.authMiddleware(context, next), { code: 10002, status: 401 });
  assert.equal(nextCalled, false);
  status = 1;
  await module.authMiddleware(context, next);
  assert.equal(nextCalled, true);
  assert.deepEqual(context.user.roles, ["reader"]);
});
