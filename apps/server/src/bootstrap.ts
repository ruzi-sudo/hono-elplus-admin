import "./env";
import { serve } from "@hono/node-server";
import { closePool } from "@hono-elplus-admin/db";
import path from "node:path";
import { env, loadedEnvFile } from "./env";
import { app } from "./routes/app.route";
import { startManagementRuntime, closeManagementRuntime } from "./runtime";
import { logEvent } from "@hono-elplus-admin/shared";

const PORT = env.PORT;
const hostname = env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1";
const envFileDisplay = loadedEnvFile ? path.relative(process.cwd(), loadedEnvFile) : "process.env";

try {
  await startManagementRuntime();
  console.log("[Server] Dependencies ready: MySQL, Redis");
} catch (error) {
  console.error(`[Server] Startup failed: ${(error as Error).message}`);
  console.error(
    "[Server] Check apps/server/.env and run pnpm dev:setup doctor; local services: pnpm docker up"
  );
  process.exit(1);
}

const server = serve(
  {
    fetch: app.fetch,
    hostname,
    port: PORT
  },
  info => {
    console.log(`[Server] Running on http://${hostname}:${info.port}/api`);
    console.log(`[Server] Docs: http://${hostname}:${info.port}/api/docs`);
    console.log(`[Server] ${env.NODE_ENV} | config: ${envFileDisplay}`);
  }
);

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  const deadline = setTimeout(() => {
    logEvent("server", "shutdown.timeout", "error");
    process.exit(1);
  }, 15_000);
  deadline.unref();
  console.log(`[Server] Received ${signal}, shutting down gracefully...`);
  await new Promise<void>((resolve, reject) => {
    server.close(error => (error ? reject(error) : resolve()));
  });
  await closeManagementRuntime();
  await closePool();
  clearTimeout(deadline);
  process.exit(0);
}

function handleShutdown(signal: string): void {
  void shutdown(signal).catch(() => {
    logEvent("server", "shutdown.failed", "error");
    process.exit(1);
  });
}

process.once("SIGINT", () => handleShutdown("SIGINT"));
process.once("SIGTERM", () => handleShutdown("SIGTERM"));
