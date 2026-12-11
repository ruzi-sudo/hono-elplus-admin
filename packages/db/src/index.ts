import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import * as schema from "./schema";
import { databaseEnvSchema } from "@hono-elplus-admin/shared/env/database";

let pool: mysql.Pool | null = null;
let readinessProbe: Promise<void> | null = null;

/** Return the shared database client after validating its environment configuration. */
export async function getDb() {
  if (!pool) {
    const parsed = databaseEnvSchema.safeParse(process.env);
    if (!parsed.success) {
      const fields = [...new Set(parsed.error.issues.map(issue => issue.path.join(".")))];
      throw new Error(`[env] Invalid database environment fields: ${fields.join(", ")}`);
    }
    pool = mysql.createPool({
      host: parsed.data.DB_HOST,
      port: parsed.data.DB_PORT,
      user: parsed.data.DB_USER,
      password: parsed.data.DB_PASSWORD,
      database: parsed.data.DB_NAME,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 100,
      connectTimeout: 5000,
      charset: "utf8mb4"
    });
  }
  return drizzle(pool, { schema, mode: "default" });
}

/** Release the shared pool during shutdown. */
export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

/** Share one database probe; a timed-out caller cannot enqueue another pending query. */
export function probeDatabase(): Promise<void> {
  readinessProbe ??= (async () => {
    await getDb();
    await pool!.query({ sql: "SELECT 1", timeout: 1500 });
  })().finally(() => {
    readinessProbe = null;
  });
  return readinessProbe;
}
