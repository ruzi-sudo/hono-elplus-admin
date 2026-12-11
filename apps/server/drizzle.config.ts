import { loadWorkspaceEnv } from "../../scripts/load-env.mjs";
import { databaseEnvSchema } from "@hono-elplus-admin/shared/env/database";
import { fileURLToPath } from "node:url";
import type { Config } from "drizzle-kit";

loadWorkspaceEnv(fileURLToPath(new URL("./", import.meta.url)));
const parsed = databaseEnvSchema.safeParse(process.env);
if (!parsed.success) {
  const fields = [...new Set(parsed.error.issues.map(issue => issue.path.join(".")))];
  throw new Error(`[env] Invalid database environment fields: ${fields.join(", ")}`);
}
const env = parsed.data;

export default {
  schema: "../../packages/db/src/schema/**/*.ts",
  out: "./drizzle",
  dialect: "mysql",
  dbCredentials: {
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME
  }
} satisfies Config;
