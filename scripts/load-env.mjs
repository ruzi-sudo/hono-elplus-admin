import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

/**
 * Read the application .env without changing the source or process environment.
 * @param {string} appDir Fixed application directory supplied by the caller.
 * @param {NodeJS.ProcessEnv} [source=process.env] Process overrides; test mode skips local files.
 * @returns {{ values: NodeJS.ProcessEnv, files: string[] }} Effective values and loaded file.
 */
export function readWorkspaceEnv(appDir, source = process.env) {
  const file = resolve(appDir, ".env");
  const files = source.NODE_ENV !== "test" && existsSync(file) ? [file] : [];
  const values = files.length ? parseEnv(readFileSync(file, "utf8")) : {};
  // Undefined entries do not represent an explicit process override.
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined) values[key] = value;
  }
  return { values, files };
}

/**
 * Load the application .env, preserving process variables and skipping files in test mode.
 * @param {string} appDir Fixed application directory supplied by the caller.
 * @returns {string | null} Loaded file, or null for process-only configuration.
 */
export function loadWorkspaceEnv(appDir) {
  const { values, files } = readWorkspaceEnv(appDir);
  for (const [key, value] of Object.entries(values)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
  return files.at(-1) ?? null;
}
