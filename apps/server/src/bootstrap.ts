import "./env";
import { serve } from "@hono/node-server";
import { eq } from "drizzle-orm";
import { startCredentialExpirationListener } from "@hono-elplus-admin/redis";
import { getDb } from "./db";
import { sysOnlineUsers } from "./db/schema";
import { app } from "./routes/app.route";

const PORT = Number(process.env.PORT) || 8080;

console.log("[Server] Starting PureAdmin API server...");
console.log(`[Server] OpenAPI docs: http://localhost:${PORT}/api/v1/docs`);
console.log(`[Server] API base: http://localhost:${PORT}/api/v1`);

void startCredentialExpirationListener(async (onlineUserId) => {
  const db = await getDb();
  await db.delete(sysOnlineUsers).where(eq(sysOnlineUsers.id, onlineUserId));
});

serve(
  {
    fetch: app.fetch,
    port: PORT,
  },
  (info) => {
    console.log(`[Server] Running on http://localhost:${info.port}`);
  },
);
