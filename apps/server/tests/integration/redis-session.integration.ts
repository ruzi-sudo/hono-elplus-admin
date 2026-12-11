import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import mysql from "mysql2/promise";
import { BIZ_CODE } from "@hono-elplus-admin/shared";
import { integrationResources } from "./resources.ts";

/** Explicit disposable MySQL/Redis only; never inherit the application's DB configuration. */
test("isolated Redis/MySQL: concurrent connect, restart, expiry, revocation failure and retry", async t => {
  const { connection: options, redisContainer } = integrationResources();
  Object.assign(process.env, {
    ACCESS_TOKEN_TTL_SECONDS: "2",
    REFRESH_TOKEN_TTL_SECONDS: "30"
  });
  const connection = await mysql.createConnection(options);
  t.after(async () => connection.end());
  const service = await import("../../src/service/redis.service.ts");
  const monitor = await import("../../src/service/monitor.service.ts");
  const { closePool } = await import("@hono-elplus-admin/db");
  const suffix = crypto.randomUUID();
  const initial = {
    userId: 1,
    username: "integration",
    onlineUserId: 987654321,
    accessToken: `access-${suffix}`,
    refreshToken: `refresh-${suffix}`
  };
  let redis: Awaited<ReturnType<typeof service.getRedisClient>> | undefined;
  try {
    const clients = await Promise.all(Array.from({ length: 20 }, () => service.getRedisClient()));
    assert.ok(clients.every(client => client === clients[0]));
    redis = clients[0];
    await connection.query(
      "REPLACE INTO sys_online_users (id, username, login_time) VALUES (?, ?, NOW() - INTERVAL 1 DAY)",
      [initial.onlineUserId, initial.username]
    );
    const [users] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT id FROM sys_users WHERE username = 'kept'"
    );
    assert.equal(users.length, 1);
    await connection.query(
      "INSERT INTO auth_users (id, name, email, legacy_user_id, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())",
      [suffix, initial.username, `${suffix}@example.invalid`, users[0].id]
    );
    await connection.query(
      "INSERT INTO auth_sessions (id, token, user_id, expires_at, created_at, updated_at) VALUES (?, ?, ?, NOW() + INTERVAL 1 DAY, NOW(), NOW())",
      [suffix, initial.accessToken, suffix]
    );
    await service.storeUserCredential(initial);
    await service.startCredentialExpirationListener();
    await delay(2300);
    assert.equal(await service.isAccessTokenOnline(initial.accessToken), false);
    assert.equal(await redis.exists(`auth:online:${initial.onlineUserId}`), 1);
    assert.deepEqual(await service.getUserCredentialByRefreshToken(initial.refreshToken), initial);
    await service.startCredentialExpirationListener();
    const [online] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT id FROM sys_online_users WHERE id = ?",
      [initial.onlineUserId]
    );
    assert.equal(online.length, 1, "compensation must preserve a refreshable old session");
    const rotated = { ...initial, refreshToken: `rotated-${suffix}` };
    const results = await Promise.all([
      service.replaceUserCredential(initial, rotated),
      service.replaceUserCredential(initial, { ...initial, refreshToken: `loser-${suffix}` })
    ]);
    assert.equal(
      results.filter(Boolean).length,
      1,
      "refresh CAS only admits one concurrent rotation"
    );
    const winner = results[0] ? rotated : { ...initial, refreshToken: `loser-${suffix}` };
    assert.equal(await service.getUserCredentialByRefreshToken(initial.refreshToken), null);
    assert.equal(await service.getUserCredentialByRefreshToken(initial.accessToken), null);
    assert.equal(
      await service.isAccessTokenOnline(initial.accessToken),
      true,
      "independent refresh renews an expired access window"
    );
    assert.equal(await service.replaceUserCredential(winner, initial), true);
    // AOF persists the test keys; graceful docker restart flushes it as well.
    execFileSync("docker", ["restart", redisContainer], { stdio: "pipe", timeout: 20000 });
    let recovered = false;
    for (let attempt = 0; attempt < 30; attempt++) {
      try {
        redis = await service.getRedisClient();
        await redis.ping();
        recovered = true;
        break;
      } catch {
        await delay(200);
      }
    }
    assert.ok(
      recovered,
      "same service instance recovers after a successful connection and Redis restart"
    );
    await service.startCredentialExpirationListener();
    await service.replaceUserCredential(initial, initial);

    // Redis ACL rejects a real EVAL command, after the DB deletion has succeeded.
    // Temporarily deny EVAL only, keeping inspection and ACL recovery available.
    await redis.sendCommand(["ACL", "SETUSER", "default", "-eval"]);
    try {
      await assert.rejects(monitor.forceOffline(initial.onlineUserId), {
        status: 503,
        code: BIZ_CODE.SERVICE_UNAVAILABLE
      });
      assert.equal(await redis.exists(`auth:online:${initial.onlineUserId}`), 1);
      const [retained] = await connection.query<mysql.RowDataPacket[]>(
        "SELECT id FROM sys_online_users WHERE id = ?",
        [initial.onlineUserId]
      );
      assert.equal(retained.length, 1, "failed Redis revocation retains SQL retry index");
    } finally {
      await redis.sendCommand(["ACL", "SETUSER", "default", "+eval"]);
    }
    await monitor.forceOffline(initial.onlineUserId);
    assert.equal(await redis.exists(`auth:online:${initial.onlineUserId}`), 0);
    assert.equal(await service.getUserCredentialByRefreshToken(initial.refreshToken), null);
    const [sessions] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT id FROM auth_sessions WHERE token = ?",
      [initial.accessToken]
    );
    const [records] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT id FROM sys_online_users WHERE id = ?",
      [initial.onlineUserId]
    );
    assert.equal(sessions.length, 0);
    assert.equal(records.length, 0);

    await service.storeUserCredential(initial);
    await redis.del(`auth:online:${initial.onlineUserId}`);
    assert.equal(
      await service.replaceUserCredential(initial, initial),
      false,
      "refresh cannot revive an index already observed missing by cleanup"
    );
    console.log(
      "Verified real Redis/MySQL: 20 concurrent connects, restart recovery, access expiry retention, compensation safety, EVAL failure retention, successful retry/session deletion, no refresh resurrection"
    );
  } finally {
    if (redis?.isReady) await redis.sendCommand(["ACL", "SETUSER", "default", "+eval"]);
    await service.closeRedisConnections();
    await closePool();
  }
});
