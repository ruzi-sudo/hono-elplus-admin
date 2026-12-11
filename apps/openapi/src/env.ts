import { loadWorkspaceEnv } from "../../../scripts/load-env.mjs";
import { openapiEnvSchema } from "@hono-elplus-admin/shared/env/openapi";
import { fileURLToPath } from "node:url";

const envPath = loadWorkspaceEnv(
  process.env.APP_ENV_DIR ?? fileURLToPath(new URL("../", import.meta.url))
);

/** Highest-priority loaded application file, or null when using process variables only. */
export const loadedEnvFile = envPath;

const parsed = openapiEnvSchema.safeParse(process.env);
if (!parsed.success) {
  const fields = [...new Set(parsed.error.issues.map(issue => issue.path.join(".")))];
  throw new Error(`[env] Invalid OpenAPI environment fields: ${fields.join(", ")}`);
}

/** Validated public API startup configuration. */
export const openapiEnv = {
  nodeEnv: parsed.data.NODE_ENV,
  port: parsed.data.OPENAPI_PORT,
  corsOrigins: parsed.data.OPENAPI_CORS_ORIGINS,
  apiKeys: parsed.data.OPENAPI_API_KEYS
};
