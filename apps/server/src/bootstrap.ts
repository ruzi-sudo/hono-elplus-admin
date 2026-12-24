import "./env";
import { serve } from "@hono/node-server";
import { eq } from "drizzle-orm";
import {
  getActiveOnlineUserIds,
  startCredentialExpirationListener,
} from "@hono-elplus-admin/redis";
import { getDb } from "./db";
import { sysOnlineUsers } from "./db/schema";
import { app } from "./routes/app.route";
import { pruneExpiredOnlineUsers } from "./service/monitor.service";

const PORT = Number(process.env.PORT) || 8080;
const ONLINE_SWEEP_INTERVAL_MS = 60_000;

console.log("[Server] Starting PureAdmin API server...");
console.log(`[Server] OpenAPI docs: http://localhost:${PORT}/api/v1/docs`);
console.log(`[Server] API base: http://localhost:${PORT}/api/v1`);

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

serve(
  {
    fetch: app.fetch,
    port: PORT,
  },
  (info) => {
    console.log(`[Server] Running on http://localhost:${info.port}`);
  },
);
