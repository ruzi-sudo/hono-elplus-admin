process.env.ENABLE_PUBLIC_REGISTRATION = "true";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import mysql from "mysql2/promise";
import { integrationResources } from "./resources.ts";

/** Verify service transactions with deliberate role-write failures on a disposable database. */
test("user creation and role replacement roll back together", async () => {
  const resources = integrationResources();
  const connection = await mysql.createConnection({
    ...resources.connection,
    multipleStatements: true
  });
  const { closePool } = await import("@hono-elplus-admin/db");
  try {
    const schema = await readFile(
      new URL("../../../../docker/mysql/init.sql", import.meta.url),
      "utf8"
    );
    await connection.query(schema);
    await connection.query(
      "CREATE TRIGGER reject_test_role BEFORE INSERT ON sys_user_roles FOR EACH ROW BEGIN IF NEW.role_id = 999 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'test role failure'; END IF; END"
    );
    const service = await import("../../src/service/user.service.ts");
    await assert.rejects(
      service.createUser({ username: "rollback", password: "test-password", roleIds: [999] })
    );
    const [failed] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT id FROM sys_users WHERE username = 'rollback'"
    );
    assert.equal(failed.length, 0);
    const { id } = await service.createUser({
      username: "kept",
      password: "test-password",
      roleIds: [1, 1]
    });
    await assert.rejects(service.updateUser({ id, username: "changed", roleIds: [999] }));
    const [users] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT username FROM sys_users WHERE id = ?",
      [id]
    );
    const [roles] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT role_id FROM sys_user_roles WHERE user_id = ?",
      [id]
    );
    assert.equal(users[0].username, "kept");
    assert.deepEqual(
      roles.map(row => row.role_id),
      [1]
    );
    const auth = await import("../../src/service/auth.service.ts");
    await connection.query("UPDATE sys_roles SET status = 0 WHERE code = 'common'");
    try {
      await assert.rejects(
        auth.register(
          "missing-default-role",
          "test@example.invalid",
          "test-password",
          "test-password"
        ),
        { status: 503 }
      );
      const [absent] = await connection.query<mysql.RowDataPacket[]>(
        "SELECT id FROM sys_users WHERE username = 'missing-default-role'"
      );
      assert.equal(absent.length, 0);
    } finally {
      await connection.query("UPDATE sys_roles SET status = 1 WHERE code = 'common'");
    }
    await connection.query(
      "CREATE TRIGGER reject_registration_role BEFORE INSERT ON sys_user_roles FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'test registration binding failure'"
    );
    try {
      await assert.rejects(
        auth.register(
          "registration-rollback",
          "test@example.invalid",
          "test-password",
          "test-password"
        ),
        { status: 503 }
      );
      const [absent] = await connection.query<mysql.RowDataPacket[]>(
        "SELECT id FROM sys_users WHERE username = 'registration-rollback'"
      );
      assert.equal(absent.length, 0, "a real role-insert failure rolls back the registered user");
    } finally {
      await connection.query("DROP TRIGGER reject_registration_role");
    }
    await auth.register("registered", "test@example.invalid", "test-password", "test-password");
    await assert.rejects(
      auth.register("registered", "test@example.invalid", "test-password", "test-password"),
      { status: 409, messageKey: "user.exists" }
    );
  } finally {
    await connection.query("DROP TRIGGER IF EXISTS reject_test_role");
    await closePool();
    await connection.end();
  }
});
