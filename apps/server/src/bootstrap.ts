import "./env";
import { eq } from "drizzle-orm";
import {
  closeRedisClient,
  getActiveOnlineUserIds,
  startCredentialExpirationListener,
} from "@hono-elplus-admin/redis";
import {
  API_BASE_PATH,
  DEFAULT_SERVER_PORT,
  ONLINE_SWEEP_INTERVAL_MS,
  SERVER_IDLE_TIMEOUT_SECONDS,
  SERVER_MAX_REQUEST_BODY_BYTES,
} from "./common/constants";
import { isApiDocsEnabled } from "./common/docs-auth";
import { closePool, getDb } from "./db";
import { sysOnlineUsers } from "./db/schema";
import { app } from "./routes/app.route";
import { pruneExpiredOnlineUsers } from "./service/monitor.service";

const PORT = Number(process.env.PORT) || DEFAULT_SERVER_PORT;

console.log("[Server] Starting PureAdmin API server...");
if (isApiDocsEnabled()) {
  console.log(
    `[Server] OpenAPI docs: http://localhost:${PORT}${API_BASE_PATH}/docs`,
  );
} else {
  console.log("[Server] OpenAPI docs: disabled (ENABLE_DOCS)");
}
console.log(`[Server] API base: http://localhost:${PORT}${API_BASE_PATH}`);

void pruneExpiredOnlineUsers().catch((err) => {
  console.error("[Server] Initial online user sweep failed:", err);
});

void startCredentialExpirationListener(async (onlineUserId) => {
  const activeIds = await getActiveOnlineUserIds([onlineUserId]);
  if (activeIds === null || activeIds.has(onlineUserId)) return;
  const db = await getDb();
  await db.delete(sysOnlineUsers).where(eq(sysOnlineUsers.id, onlineUserId));
});

const onlineSweepTimer = setInterval(() => {
  void pruneExpiredOnlineUsers().catch((err) => {
    console.error("[Server] Periodic online user sweep failed:", err);
  });
}, ONLINE_SWEEP_INTERVAL_MS);
onlineSweepTimer.unref();

const server = Bun.serve({
  port: PORT,
  development: false,
  idleTimeout: SERVER_IDLE_TIMEOUT_SECONDS,
  maxRequestBodySize: SERVER_MAX_REQUEST_BODY_BYTES,
  fetch(request, bunServer) {
    return app.fetch(request, bunServer);
  },
});

console.log(
  `[Server] Running on http://localhost:${server.port} (Bun ${Bun.version})`,
);

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Server] Received ${signal}, shutting down gracefully...`);
  clearInterval(onlineSweepTimer);
  await server.stop();
  await Promise.allSettled([closeRedisClient(), closePool()]);
  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
