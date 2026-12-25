import {
  createRateLimiter,
  defaultRedisManager,
  type RateLimiter,
  type RedisClientManager,
} from "@hono-elplus-admin/redis";
import {
  OPEN_API_REDIS_CONNECT_TIMEOUT_MS,
  OPEN_API_REDIS_COOLDOWN_MS,
} from "../common/constants";

export interface ResilientRedisOptions {
  connectTimeoutMs?: number;
  cooldownMs?: number;
}

/**
 * 为公网开放 API 包装快速失败与短暂熔断的 Redis 管理器：
 * - Redis 正常时零额外开销，直接复用底层长连接；
 * - Redis 不可达或建连挂起时在毫秒级快速超时并进入短暂冷却期，
 *   立即降级到有界内存限流/防重放存储，避免请求阻塞至 504 雪崩；
 * - 冷却期满后自动重新探活恢复分布式模式。
 */
export function createResilientRedisManager(
  baseManager: RedisClientManager = defaultRedisManager,
  options: ResilientRedisOptions = {},
): RedisClientManager {
  const connectTimeoutMs = Math.max(
    50,
    options.connectTimeoutMs ?? OPEN_API_REDIS_CONNECT_TIMEOUT_MS,
  );
  const cooldownMs = Math.max(
    100,
    options.cooldownMs ?? OPEN_API_REDIS_COOLDOWN_MS,
  );
  let degradedUntil = 0;

  async function getClient() {
    if (Date.now() < degradedUntil) {
      throw new Error("Redis temporarily degraded (circuit open)");
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const connectPromise = baseManager.getClient();
      connectPromise.catch(() => {
        /* 避免超时后底层重连失败触发 UnhandledPromiseRejection */
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new Error(`Redis connect timeout after ${connectTimeoutMs}ms`),
          );
        }, connectTimeoutMs);
        timer.unref();
      });

      const client = await Promise.race([connectPromise, timeoutPromise]);
      degradedUntil = 0;
      return client;
    } catch (err) {
      degradedUntil = Date.now() + cooldownMs;
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  return {
    getClient,
    configureKeyspaceEvents: (events?: string) =>
      baseManager.configureKeyspaceEvents(events),
    subscribeExpiredKeys: (onExpired) =>
      baseManager.subscribeExpiredKeys(onExpired),
    close: async () => {
      degradedUntil = 0;
      await baseManager.close();
    },
  };
}

export const openApiRedisManager: RedisClientManager =
  createResilientRedisManager();

export const openApiRateLimiter: RateLimiter = createRateLimiter({
  manager: openApiRedisManager,
});
