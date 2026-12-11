import "../env";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { env } from "../env";

// This baseline contains exactly these historical migrations; future migrations must run normally.
const BASELINE_TAGS = [
  "0000_add_api_permissions",
  "0001_add_api_permission_metadata",
  "0002_remove_avatar"
] as const;

async function initializeDatabase(): Promise<void> {
  const migrationsFolder = fileURLToPath(new URL("../../drizzle/", import.meta.url));
  const journal: { entries: { tag: string; when: number }[] } = JSON.parse(
    await readFile(new URL("../../drizzle/meta/_journal.json", import.meta.url), "utf8")
  );
  if (!BASELINE_TAGS.every((tag, index) => journal.entries[index]?.tag === tag)) {
    throw new Error("Baseline migration tags do not match the historical journal");
  }
  const migrations = readMigrationFiles({ migrationsFolder }).slice(0, BASELINE_TAGS.length);
  if (
    migrations.some((migration, index) => migration.folderMillis !== journal.entries[index].when)
  ) {
    throw new Error("Baseline migration timestamps do not match the journal");
  }
  const baseline = await readFile(
    new URL("../../../../docker/mysql/init.sql", import.meta.url),
    "utf8"
  );
  const connection = await mysql.createConnection({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    multipleStatements: true
  });
  // MySQL advisory locks are connection-scoped and limited to 64 characters.
  const lockName = `db-init:${createHash("sha256").update(env.DB_NAME).digest("hex").slice(0, 56)}`;
  let locked = false;
  try {
    const [locks] = await connection.execute<mysql.RowDataPacket[]>(
      "SELECT GET_LOCK(?, 10) AS acquired",
      [lockName]
    );
    if (Number(locks[0].acquired) !== 1)
      throw new Error("Database initialization lock unavailable");
    locked = true;
    const [tables] = await connection.query<mysql.RowDataPacket[]>("SHOW TABLES");
    if (tables.length !== 0)
      throw new Error("Database initialization requires a completely empty database");
    // DDL cannot be rolled back atomically. Leave any partial schema for explicit operator recovery.
    await connection.query(baseline);
    // Match drizzle-orm's MySQL dialect migration table in the selected database.
    await connection.query(`CREATE TABLE __drizzle_migrations (
      id SERIAL PRIMARY KEY,
      hash TEXT NOT NULL,
      created_at BIGINT
    )`);
    await connection.beginTransaction();
    try {
      for (const migration of migrations) {
        await connection.execute(
          "INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)",
          [migration.hash, migration.folderMillis]
        );
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    }
    console.log(
      "[db-init] Empty database initialized; baseline history registered through 0002_remove_avatar."
    );
  } finally {
    try {
      if (locked) await connection.execute("SELECT RELEASE_LOCK(?)", [lockName]);
    } finally {
      await connection.end();
    }
  }
}

initializeDatabase().catch(() => {
  console.error(
    "[db-init] Initialization refused or failed. Requires an empty database and matching baseline history; partial data is retained for manual recovery."
  );
  process.exitCode = 1;
});
