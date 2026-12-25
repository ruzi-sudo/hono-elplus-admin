import type { RedisClientManager } from "@hono-elplus-admin/redis";
import {
  HEALTH_CHECK_TIMEOUT_MS,
  OPEN_API_SERVICE_NAME,
} from "../../common/constants";
import { resolveSignatureWindowSeconds } from "../../common/signature";
import { openApiRedisManager } from "../../service/redis-client";

export async function checkHealthStatus(
  manager: RedisClientManager = openApiRedisManager,
) {
  let redisStatus: "ok" | "degraded" = "degraded";
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const pingPromise = manager
      .getClient()
      .then((client) => client.ping())
      .then((reply) =>
        reply === "PONG" ? ("ok" as const) : ("degraded" as const),
      );

    const timeoutPromise = new Promise<"degraded">((resolve) => {
      timer = setTimeout(() => resolve("degraded"), HEALTH_CHECK_TIMEOUT_MS);
      timer.unref();
    });

    redisStatus = await Promise.race([pingPromise, timeoutPromise]);
  } catch {
    redisStatus = "degraded";
  } finally {
    if (timer) clearTimeout(timer);
  }

  return {
    status: redisStatus === "ok" ? ("ok" as const) : ("degraded" as const),
    service: OPEN_API_SERVICE_NAME,
    timestamp: new Date().toISOString(),
    checks: {
      redis: redisStatus,
    },
  };
}

export function getServiceMeta(
  env: NodeJS.ProcessEnv = process.env,
  now = new Date(),
) {
  return {
    service: OPEN_API_SERVICE_NAME,
    apiVersion: "v1" as const,
    serverTime: now.toISOString(),
    unixTimestamp: Math.floor(now.getTime() / 1000),
    signatureWindowSeconds: resolveSignatureWindowSeconds(env),
  };
}
