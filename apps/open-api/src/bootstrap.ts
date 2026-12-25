import { loadOpenApiEnv } from "./env";
import { closeRedisClient } from "@hono-elplus-admin/redis";
import {
  DEFAULT_OPEN_API_PORT,
  OPEN_API_BASE_PATH,
  OPEN_API_DOCS_PATH,
  OPEN_API_IDLE_TIMEOUT_SECONDS,
  OPEN_API_MAX_REQUEST_BODY_BYTES,
} from "./common/constants";
import { isOpenApiDocsEnabled } from "./common/docs-toggle";
import { loadOpenApiApps } from "./common/signature";
import { createOpenApiApp } from "./routes/app.route";

loadOpenApiEnv();

const app = createOpenApiApp();
const PORT = Number(process.env.OPEN_API_PORT) || DEFAULT_OPEN_API_PORT;

const configuredApps = loadOpenApiApps();

console.log("[OpenAPI] Starting PureAdmin Open API server...");
console.log(
  `[OpenAPI] API base: http://localhost:${PORT}${OPEN_API_BASE_PATH}`,
);
if (isOpenApiDocsEnabled()) {
  console.log(
    `[OpenAPI] Public docs: http://localhost:${PORT}${OPEN_API_DOCS_PATH}`,
  );
} else {
  console.log("[OpenAPI] Public docs: disabled (OPEN_API_ENABLE_DOCS)");
}
console.log(
  `[OpenAPI] Loaded ${configuredApps.size} enabled partner application(s)`,
);

const server = Bun.serve({
  port: PORT,
  development: false,
  idleTimeout: OPEN_API_IDLE_TIMEOUT_SECONDS,
  maxRequestBodySize: OPEN_API_MAX_REQUEST_BODY_BYTES,
  fetch(request, bunServer) {
    return app.fetch(request, bunServer);
  },
});

console.log(
  `[OpenAPI] Running on http://localhost:${server.port} (Bun ${Bun.version})`,
);

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[OpenAPI] Received ${signal}, shutting down gracefully...`);
  await server.stop();
  await Promise.allSettled([closeRedisClient()]);
  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
