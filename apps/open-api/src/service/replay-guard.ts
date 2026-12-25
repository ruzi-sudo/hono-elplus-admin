import { createHash } from "node:crypto";
import type { RedisClientManager } from "@hono-elplus-admin/redis";
import { MAX_FALLBACK_NONCE_ENTRIES } from "../common/constants";
import { openApiRedisManager } from "./redis-client";

export interface ReplayGuard {
  /**
   * 原子记录 (appKey, nonce)。
   * 返回 `true` 表示首次使用（放行），`false` 表示已被使用（重放攻击，必须拒绝）。
   */
  consumeNonce: (
    appKey: string,
    nonce: string,
    ttlSeconds: number,
  ) => Promise<boolean>;
  /** 仅用于测试重置进程内降级缓存 */
  clearFallbackCache: () => void;
}

export function buildNonceRedisKey(appKey: string, nonce: string): string {
  const digest = createHash("sha256")
    .update(`${appKey}\0${nonce}`, "utf8")
    .digest("hex");
  return `openapi:nonce:${digest}`;
}

export function createReplayGuard(
  manager: RedisClientManager = openApiRedisManager,
): ReplayGuard {
  const fallbackStore = new Map<string, number>();

  function consumeFallback(key: string, ttlSeconds: number): boolean {
    const now = Date.now();
    const existingExpiry = fallbackStore.get(key);
    if (existingExpiry !== undefined && existingExpiry > now) {
      return false;
    }

    if (fallbackStore.size >= MAX_FALLBACK_NONCE_ENTRIES) {
      for (const [entryKey, expiresAt] of fallbackStore) {
        if (expiresAt <= now) fallbackStore.delete(entryKey);
      }
      if (fallbackStore.size >= MAX_FALLBACK_NONCE_ENTRIES) {
        const oldestKey = fallbackStore.keys().next().value;
        if (oldestKey) fallbackStore.delete(oldestKey);
      }
    }

    fallbackStore.set(key, now + ttlSeconds * 1000);
    return true;
  }

  async function consumeNonce(
    appKey: string,
    nonce: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    const safeTtl = Math.max(1, Math.ceil(ttlSeconds));
    const key = buildNonceRedisKey(appKey, nonce);

    try {
      const redis = await manager.getClient();
      const result = await redis.set(key, "1", {
        NX: true,
        EX: safeTtl,
      });
      return result === "OK";
    } catch {
      return consumeFallback(key, safeTtl);
    }
  }

  function clearFallbackCache(): void {
    fallbackStore.clear();
  }

  return {
    consumeNonce,
    clearFallbackCache,
  };
}

export const defaultReplayGuard = createReplayGuard();
