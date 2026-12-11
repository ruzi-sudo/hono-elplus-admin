import { fileURLToPath } from "node:url";
import { loadWorkspaceEnv } from "../../../scripts/load-env.mjs";
import { serve } from "@hono/node-server";
import { z } from "zod";
import { logEvent } from "@hono-elplus-admin/shared";
import { createCombinedApp } from "./app.ts";

// Pin child applications to this host's configuration, never a sibling application's .env.
process.env.APP_ENV_DIR = fileURLToPath(new URL("../", import.meta.url));
loadWorkspaceEnv(process.env.APP_ENV_DIR);
const parsed = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(8080),
    WORKER_ENABLED: z.enum(["true", "false"]).default("true")
  })
  .safeParse(process.env);
if (!parsed.success) throw new Error("Invalid combined runtime environment");
const config = parsed.data;
// Load the combined environment before importing either application's configuration.
const management = await import("@hono-elplus-admin/server/runtime");
const { app: openapi } = await import("@hono-elplus-admin/openapi/app");
const { closePool } = await import("@hono-elplus-admin/db");
let worker:
  | Awaited<ReturnType<typeof import("@hono-elplus-admin/worker/runtime").startWorkerRuntime>>
  | undefined;
try {
  await management.startManagementRuntime();
  if (config.WORKER_ENABLED === "true")
    worker = await (await import("@hono-elplus-admin/worker/runtime")).startWorkerRuntime();
} catch {
  await management.closeManagementRuntime();
  await closePool();
  throw new Error("Combined runtime startup failed");
}
let server: ReturnType<typeof serve> | undefined;
const app = createCombinedApp({
  management: management.app,
  openapi,
  staticRoot: fileURLToPath(new URL("../../web/dist", import.meta.url)),
  readiness: async () => {
    const response = await management.app.request("/api/ready");
    if (!response.ok) throw new Error("Management unavailable");
    await worker?.ready();
  }
});
try {
  server = serve({ fetch: app.fetch, port: config.PORT, hostname: "0.0.0.0" });
} catch (error) {
  await worker?.close();
  await management.closeManagementRuntime();
  await closePool();
  throw error;
}
const runningServer = server;
let stopping = false;
async function shutdown(): Promise<void> {
  if (stopping) return;
  stopping = true;
  const deadline = setTimeout(() => process.exit(1), 30_000);
  await new Promise<void>((resolve, reject) =>
    runningServer.close(error => (error ? reject(error) : resolve()))
  );
  await worker?.close();
  await management.closeManagementRuntime();
  await closePool();
  clearTimeout(deadline);
  process.exit(0);
}
function stop(): void {
  void shutdown().catch(() => {
    logEvent("all", "shutdown.failed", "error");
    process.exit(1);
  });
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
