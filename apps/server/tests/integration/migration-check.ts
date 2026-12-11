import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { integrationResources } from "./resources.ts";

const resources = integrationResources();
const connection = await mysql.createConnection(resources.connection);
const initialize = () =>
  spawnSync(process.execPath, ["--import", "tsx", "src/db/init-database.ts"], {
    cwd: process.cwd(),
    env: process.env,
    encoding: "utf8",
    timeout: 30000
  });
const concurrentInit = () =>
  new Promise<number | null>((resolve, reject) => {
    const child = spawn(process.execPath, ["--import", "tsx", "src/db/init-database.ts"], {
      cwd: process.cwd(),
      env: process.env,
      stdio: "ignore",
      timeout: 30000
    });
    child.once("error", reject);
    child.once("exit", resolve);
  });
try {
  const [tables] = await connection.query<mysql.RowDataPacket[]>("SHOW TABLES");
  assert.equal(tables.length, 0, "migration acceptance must start with an empty database");
  const db = drizzle(connection);
  const config = { migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)) };
  assert.deepEqual(
    (await Promise.all([concurrentInit(), concurrentInit()])).toSorted(),
    [0, 1],
    "concurrent init must have exactly one success and one nonempty rejection"
  );
  const snapshot = async () => {
    const [names] = await connection.query<mysql.RowDataPacket[]>("SHOW TABLES");
    const rows = [];
    for (const name of names.map(row => String(Object.values(row)[0])).toSorted()) {
      const [content] = await connection.query<mysql.RowDataPacket[]>(
        `SELECT * FROM \`${name.replaceAll("`", "``")}\``
      );
      rows.push([name, content]);
    }
    return JSON.stringify(rows);
  };
  const before = await snapshot();
  assert.notEqual(
    initialize().status,
    0,
    "repeat initialization must reject the nonempty database"
  );
  assert.equal(await snapshot(), before, "rejected initialization must preserve all data");
  const [history] = await connection.query<mysql.RowDataPacket[]>(
    "SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at"
  );
  assert.deepEqual(
    history.map(row => [row.hash, Number(row.created_at)]),
    readMigrationFiles(config)
      .slice(0, 3)
      .map(migration => [migration.hash, migration.folderMillis])
  );
  await migrate(db, config);
  await migrate(db, config);
  const [defaults] = await connection.query<mysql.RowDataPacket[]>(
    "SELECT TABLE_NAME, COLUMN_NAME, COLUMN_DEFAULT FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('sys_api_permissions', 'sys_configs', 'sys_login_logs', 'sys_online_users', 'sys_pages', 'sys_roles', 'sys_system_logs', 'sys_users') AND COLUMN_NAME IN ('created_at', 'updated_at', 'login_time')"
  );
  assert.equal(defaults.length, 13);
  for (const column of defaults) {
    assert.match(
      String(column.COLUMN_DEFAULT),
      /^CURRENT_TIMESTAMP(?:\(\))?$/i,
      `${column.TABLE_NAME}.${column.COLUMN_NAME}`
    );
  }
  const [indexes] = await connection.query<mysql.RowDataPacket[]>(
    "SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND INDEX_NAME IN ('idx_configs_key', 'idx_roles_code', 'idx_users_username')"
  );
  assert.equal(indexes.length, 3);
  assert.ok(
    indexes.every(index => index.NON_UNIQUE === 1),
    "baseline named lookup indexes are nonunique; field constraints own uniqueness"
  );
  const [roles] = await connection.query<mysql.RowDataPacket[]>(
    "SELECT id FROM sys_roles WHERE code = 'admin' AND status = 1"
  );
  assert.equal(roles.length, 1, "migration must establish the administrator role before seed");
  console.log(
    "PASS: empty database init, nonempty rejection preserves data, real baseline hashes, repeat migration"
  );
} catch {
  console.error("FAIL: empty database migration/repeat migration or administrator role baseline");
  process.exitCode = 1;
} finally {
  await connection.end();
}
