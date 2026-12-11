import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";

/** Load the service with isolated drivers; never open a database or Redis socket. */
async function loadService() {
  const state = {
    clients: [] as any[],
    fail: false,
    deleted: [] as unknown[],
    callback: null as null | ((key: string) => Promise<void>),
    index: null as string | null,
    payload: null as string | null,
    exists: 1
  };
  const createClient = () => {
    const client: any = {
      isReady: false,
      isOpen: false,
      on() {},
      async connect() {
        client.isOpen = true;
        await Promise.resolve();
        if (state.fail) {
          client.isOpen = false;
          throw new Error("redis://secret:password@host");
        }
        client.isReady = true;
      },
      destroy() {
        client.isReady = false;
        client.isOpen = false;
      },
      duplicate: createClient,
      async configSet() {},
      async subscribe(_channel: string, callback: typeof state.callback) {
        state.callback = callback;
      },
      async get(key: string) {
        if (state.fail) throw new Error("secret-token");
        return key.startsWith("auth:online:") ? state.index : state.payload;
      },
      async exists() {
        if (state.fail) throw new Error("secret-token");
        return state.exists;
      },
      async eval() {
        if (state.fail) throw new Error("secret-token");
        return 1;
      }
    };
    state.clients.push(client);
    return client;
  };
  const db = {
    select: () => ({ from: () => ({ where: async () => [] }) }),
    delete: (table: string) => ({
      where: async (condition: unknown) => {
        if (state.fail) throw new Error("database password");
        state.deleted.push([table, condition]);
      }
    })
  };
  const source = await readFile(
    new URL("../../src/service/redis.service.ts", import.meta.url),
    "utf8"
  );
  const key = `redisTest${crypto.randomUUID().replaceAll("-", "")}`;
  (globalThis as any)[key] = { createClient, getDb: async () => db };
  const prelude = `
    const { createClient, getDb } = globalThis[${JSON.stringify(key)}];
    const env = { REDIS_URL: 'redis://127.0.0.1:6379', ACCESS_TOKEN_TTL_SECONDS: 86400, REFRESH_TOKEN_TTL_SECONDS: 604800 };
    const eq = (a, b) => [a, b]; const lt = eq;
    const sysOnlineUsers = { id: 'id', loginTime: 'loginTime' };
    const authSessions = { token: 'token' };
    class ApiException extends Error {
      constructor(code, status, options) { super(options.message); this.code = code; this.status = status; }
    }
    class ServiceUnavailableException extends ApiException {
      constructor(message) { super(503, 503, { message }); }
    }
  `;
  const isolated = source.replace(/^import[\s\S]*?;\r?\n/gm, statement =>
    statement.includes("node:crypto") ? statement : ""
  );
  const module = await import(
    `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(prelude + isolated)).toString("base64")}`
  );
  delete (globalThis as any)[key];
  return { module, state };
}

test("concurrent connection shares one attempt and reconnects after disconnect/failure", async () => {
  const { module, state } = await loadService();
  const [first, second] = await Promise.all([module.getRedisClient(), module.getRedisClient()]);
  assert.equal(first, second);
  assert.equal(state.clients.length, 1);
  first.destroy();
  const recovered = await module.getRedisClient();
  assert.notEqual(first, recovered);
  recovered.destroy();
  state.fail = true;
  await assert.rejects(module.getRedisClient(), { status: 503, code: 503 });
  state.fail = false;
  assert.ok((await module.getRedisClient()).isReady);
  await module.closeRedisConnections();
});

test("dependency failure never becomes false/null or leaks driver secrets", async () => {
  const { module, state } = await loadService();
  await module.getRedisClient();
  state.fail = true;
  for (const call of [
    () => module.isAccessTokenOnline("token"),
    () => module.getUserCredentialByRefreshToken("token"),
    () => module.removeUserCredentialByOnlineUserId(1)
  ]) {
    await assert.rejects(call(), (error: any) => {
      assert.equal(error.status, 503);
      assert.equal(error.code, 503);
      assert.doesNotMatch(error.message, /secret|password/);
      return true;
    });
  }
  assert.deepEqual(state.deleted, []);
  await module.closeRedisConnections();
});

test("access expiry retains refreshable online index; missed expiry is checked before deleting", async () => {
  const { module, state } = await loadService();
  await module.startCredentialExpirationListener();
  assert.ok(state.callback);
  await state.callback!("auth:credential:1:hash");
  assert.deepEqual(state.deleted, []);
  await state.callback!("auth:online:1");
  assert.deepEqual(state.deleted, []);
  state.exists = 0;
  await state.callback!("auth:online:1");
  assert.equal(state.deleted.length, 1);
  state.clients[1].destroy();
  await module.startCredentialExpirationListener();
  assert.equal(state.clients.length, 3);
  await module.closeRedisConnections();
});

test("refresh lookup rejects legacy access-as-refresh mappings", async () => {
  const { module, state } = await loadService();
  state.payload = JSON.stringify({ accessToken: "access", refreshToken: "access" });
  assert.equal(await module.getUserCredentialByRefreshToken("access"), null);
  state.payload = JSON.stringify({ accessToken: "access", refreshToken: "refresh" });
  assert.equal((await module.getUserCredentialByRefreshToken("refresh")).accessToken, "access");
  assert.equal(await module.getUserCredentialByRefreshToken("other"), null);
  await module.closeRedisConnections();
});
