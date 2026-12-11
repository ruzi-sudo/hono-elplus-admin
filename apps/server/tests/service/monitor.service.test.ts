import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";

test("revocation failure retains index; batches delete only captured successful IDs", async () => {
  const removed: number[] = [];
  const deleted: number[] = [];
  let failId = 1;
  const db = {
    select: () => ({ from: () => ({ where: async () => [{ id: 1 }, { id: 2 }] }) }),
    delete: () => ({ where: async (id: number) => deleted.push(id) })
  };
  const source = await readFile(
    new URL("../../src/service/monitor.service.ts", import.meta.url),
    "utf8"
  );
  const key = `monitorTest${crypto.randomUUID().replaceAll("-", "")}`;
  (globalThis as any)[key] = {
    getDb: async () => db,
    removeUserCredentialByOnlineUserId: async (id: number) => {
      if (id === failId) throw new Error("unavailable");
      removed.push(id);
    }
  };
  const prelude = `
    const { getDb, removeUserCredentialByOnlineUserId } = globalThis[${JSON.stringify(key)}];
    const eq = (_column, value) => value;
    const sysOnlineUsers = { id: 'id', username: 'username', userId: 'userId' };
    class ApiException extends Error {
      constructor(code, status, options) { super(options.message); this.code = code; this.status = status; }
    }
    class ServiceUnavailableException extends ApiException {
      constructor(message) { super(503, 503, { message }); }
    }
  `;
  const isolated = source.replace(/^import[\s\S]*?;\r?\n/gm, "");
  const module = await import(
    `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(prelude + isolated)).toString("base64")}`
  );
  delete (globalThis as any)[key];
  await assert.rejects(module.forceOffline(1), { status: 503, code: 503 });
  assert.deepEqual(deleted, []);
  failId = 2;
  await assert.rejects(module.forceOfflineByUserId(42), { status: 503 });
  assert.deepEqual(removed, [1]);
  assert.deepEqual(deleted, [1]);
  failId = 0;
  await module.forceOfflineByUsername("admin");
  assert.deepEqual(deleted, [1, 1, 2]);
});
