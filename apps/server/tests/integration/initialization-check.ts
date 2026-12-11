import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import mysql from "mysql2/promise";
import { integrationResources } from "./resources.ts";

const resources = integrationResources();
const connection = await mysql.createConnection(resources.connection);
const seed = (username = "admin", password = "first-custom-123") =>
  spawnSync(process.execPath, ["--import", "tsx", "src/db/seed-admin.ts"], {
    cwd: process.cwd(),
    encoding: "utf8",
    timeout: 30000,
    env: { ...process.env, SEED_ADMIN_USERNAME: username, SEED_ADMIN_PASSWORD: password }
  });
try {
  assert.equal(seed().status, 0);
  const [before] = await connection.query<mysql.RowDataPacket[]>(
    "SELECT password FROM sys_users WHERE username='admin'"
  );
  assert.equal(seed("admin", "second-custom-456").status, 0);
  const [after] = await connection.query<mysql.RowDataPacket[]>(
    "SELECT password FROM sys_users WHERE username='admin'"
  );
  assert.equal(before[0].password, after[0].password);
  const [adminBindings] = await connection.query<mysql.RowDataPacket[]>(
    "SELECT ur.* FROM sys_user_roles ur JOIN sys_users u ON u.id=ur.user_id WHERE u.username='admin'"
  );
  assert.equal(adminBindings.length, 1, "repeated seed must not duplicate administrator bindings");
  await connection.execute(
    "INSERT INTO sys_users(username,password,status) VALUES('ordinary','not-a-password',1)"
  );
  assert.notEqual(seed("ordinary").status, 0);
  const [bindings] = await connection.query<mysql.RowDataPacket[]>(
    "SELECT ur.* FROM sys_user_roles ur JOIN sys_users u ON u.id=ur.user_id WHERE u.username='ordinary'"
  );
  assert.equal(bindings.length, 0);
  const { login } = await import("../../src/service/auth.service.ts");
  const request = new Request("http://localhost:8080/login", { method: "POST" });
  const result = await login("admin", "first-custom-123", request);
  assert.ok(result.accessToken);
  assert.ok(result.roles.includes("admin"));
  const { app } = await import("../../src/routes/app.route.ts");
  const mine = (token: string) =>
    app.request("/api/mine", {
      headers: { Authorization: `Bearer ${token}` }
    });
  assert.equal((await mine(result.accessToken)).status, 200);
  const { createUser } = await import("../../src/service/user.service.ts");
  const { id: noRoleId } = await createUser({
    username: "no-role",
    password: "no-role-custom-123"
  });
  const noRole = await login("no-role", "no-role-custom-123", request);
  assert.equal((await mine(noRole.accessToken)).status, 403);
  const { isAccessTokenOnline } = await import("../../src/service/redis.service.ts");
  assert.equal(
    await isAccessTokenOnline(noRole.accessToken),
    true,
    "403 must preserve credentials"
  );
  assert.equal((await mine(noRole.accessToken)).status, 403);
  await connection.execute("UPDATE sys_users SET status = 0 WHERE id = ?", [noRoleId]);
  assert.equal((await mine(noRole.accessToken)).status, 401);
  await assert.rejects(login("admin", "admin123", request));
  await assert.rejects(login("admin", "second-custom-456", request));
  console.log(
    "PASS: custom-password login, repeated seed, ordinary-user conflict, default password rejected, admin 200, no-role 403 preserves credentials, disabled 401"
  );
} finally {
  const { drainBackgroundTasks } = await import("../../src/service/background-tasks.ts");
  await drainBackgroundTasks();
  await connection.end();
  const { closePool } = await import("@hono-elplus-admin/db");
  const { closeRedisConnections } = await import("../../src/service/redis.service.ts");
  await closeRedisConnections();
  await closePool();
}
