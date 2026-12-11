import { logEvent } from "@hono-elplus-admin/shared";
import { loadWorkspaceEnv } from "../../../scripts/load-env.mjs";
import { fileURLToPath } from "node:url";
import { startWorkerRuntime } from "./runtime.ts";

loadWorkspaceEnv(fileURLToPath(new URL("../", import.meta.url)));
const runtime = await startWorkerRuntime();
console.log(`[Worker] Running with concurrency ${runtime.config.WORKER_CONCURRENCY}`);

let shuttingDown = false;
async function shutdown(): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  const deadline = setTimeout(() => {
    logEvent("worker", "shutdown.timeout", "error");
    process.exit(1);
  }, runtime.config.WORKER_SHUTDOWN_TIMEOUT_MS);
  await runtime.close();
  clearTimeout(deadline);
  process.exit(0);
}
function handleShutdown(): void {
  void shutdown().catch(() => {
    logEvent("worker", "shutdown.failed", "error");
    process.exit(1);
  });
}
process.once("SIGINT", handleShutdown);
process.once("SIGTERM", handleShutdown);
