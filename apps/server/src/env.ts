import { loadWorkspaceEnv } from "../../../scripts/load-env.mjs";
import { serverEnvSchema } from "@hono-elplus-admin/shared/env/server";
import { fileURLToPath } from "node:url";

const envPath = loadWorkspaceEnv(
  process.env.APP_ENV_DIR ?? fileURLToPath(new URL("../", import.meta.url))
);

/** Highest-priority loaded application file, or null when using process variables only. */
export const loadedEnvFile = envPath;

/**
 * 脱敏 Redis 连接串中的密码
 */
export function maskConnectionUrl(url: string): string {
  if (!URL.canParse(url)) return "[invalid URL]";
  const parsed = new URL(url);
  return `${parsed.protocol}//${parsed.host}`;
}

const parsed = serverEnvSchema.safeParse(process.env);
if (!parsed.success) {
  const fields = [...new Set(parsed.error.issues.map(issue => issue.path.join(".")))];
  throw new Error(
    `[env] Invalid server environment fields: ${fields.join(", ")}. ` +
      "Check apps/server/.env or process variables; BETTER_AUTH_SECRET requires at least 32 characters. " +
      "For missing local configuration, run: pnpm dev:setup --skip-docker --skip-seed"
  );
}

/** Validated startup configuration; explicit invalid values always reject startup. */
export const env = parsed.data;
