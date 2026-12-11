import "./env";
import { serve } from "@hono/node-server";
import { closePool } from "@hono-elplus-admin/db";
import path from "node:path";
import { app } from "./app";
import { loadedEnvFile, openapiEnv } from "./env";
import { logEvent } from "@hono-elplus-admin/shared";

const envFileDisplay = loadedEnvFile ? path.relative(process.cwd(), loadedEnvFile) : "process.env";

const hostname = openapiEnv.nodeEnv === "production" ? "0.0.0.0" : "127.0.0.1";

const server = serve(
  {
    fetch: app.fetch,
    hostname,
    port: openapiEnv.port
  },
  info => {
    console.log(`[OpenAPI] Running on http://${hostname}:${info.port}`);
    console.log(`[OpenAPI] Docs: http://${hostname}:${info.port}/docs`);
    console.log(`[OpenAPI] ${openapiEnv.nodeEnv} | config: ${envFileDisplay}`);
    if (!openapiEnv.apiKeys.length) {
      console.warn("[OpenAPI] No API keys configured; authenticated requests will be denied.");
    }
  }
);

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  const deadline = setTimeout(() => {
    logEvent("openapi", "shutdown.timeout", "error");
    process.exit(1);
  }, 15_000);
  deadline.unref();
  console.log(`[OpenAPI] Received ${signal}, shutting down gracefully...`);
  await new Promise<void>((resolve, reject) => {
    server.close(error => (error ? reject(error) : resolve()));
  });
  await closePool();
  clearTimeout(deadline);
  process.exit(0);
}

function handleShutdown(signal: string): void {
  void shutdown(signal).catch(() => {
    logEvent("openapi", "shutdown.failed", "error");
    process.exit(1);
  });
}

process.once("SIGINT", () => handleShutdown("SIGINT"));
process.once("SIGTERM", () => handleShutdown("SIGTERM"));
