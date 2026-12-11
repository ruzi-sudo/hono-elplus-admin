import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadWorkspaceEnv } from "./load-env.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
loadWorkspaceEnv(path.join(root, "apps/server"));
// Reuse installed server drivers instead of adding root runtime dependencies.
const require = createRequire(path.join(root, "apps/server/package.json"));
const mysql = require("mysql2/promise");
const { createClient } = require("redis");
let connection;
let redis;
try {
  connection = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD ?? "",
    database: process.env.DB_NAME || "hono_elplus_admin",
    connectTimeout: 5000
  });
  await connection.query("SELECT 1");
  redis = createClient({
    url: process.env.REDIS_URL || "redis://127.0.0.1:6379",
    socket: { reconnectStrategy: false, connectTimeout: 5000 }
  });
  redis.on("error", () => {});
  await redis.connect();
  if ((await redis.ping()) !== "PONG") throw new Error("Redis ping failed");
  console.log("[services] MySQL authentication/query and Redis PING succeeded");
} catch {
  console.error(
    "[services] Protocol check failed; verify selected environment, credentials and service readiness"
  );
  process.exitCode = 1;
} finally {
  await connection?.end();
  if (redis?.isOpen) redis.destroy();
}
