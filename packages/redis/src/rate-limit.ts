import { createHash } from 'node:crypto';
import { defaultRedisManager, type RedisClientManager } from './client.js';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
}

export interface RateLimiterOptions {
  manager?: RedisClientManager;
  keyPrefix?: string;
}

export interface RateLimiter {
  checkRateLimit: (
    scope: string,
    identifier: string,
    limit: number,
    windowSeconds: number,
  ) => Promise<RateLimitResult>;
}

export function buildRateLimitKey(
  scope: string,
  identifier: string,
  prefix = 'ratelimit',
): string {
  const hash = createHash('sha256').update(identifier).digest('hex');
  return `${prefix}:${scope}:${hash}`;
}

const MAX_FALLBACK_ENTRIES = 10_000;

interface FallbackBucket {
  count: number;
  expiresAt: number;
}

export function createRateLimiter(options: RateLimiterOptions = {}): RateLimiter {
  const manager = options.manager ?? defaultRedisManager;
  const prefix = options.keyPrefix ?? 'ratelimit';
  const fallbackStore = new Map<string, FallbackBucket>();

  function checkFallbackRateLimit(
    key: string,
    limit: number,
    windowSeconds: number,
  ): RateLimitResult {
    const now = Date.now();
    const existing = fallbackStore.get(key);
    if (!existing || existing.expiresAt <= now) {
      if (fallbackStore.size >= MAX_FALLBACK_ENTRIES) {
        for (const [entryKey, bucket] of fallbackStore) {
          if (bucket.expiresAt <= now) fallbackStore.delete(entryKey);
        }
        if (fallbackStore.size >= MAX_FALLBACK_ENTRIES) {
          const oldestKey = fallbackStore.keys().next().value;
          if (oldestKey) fallbackStore.delete(oldestKey);
        }
      }
      const nextCount = 1;
      fallbackStore.set(key, {
        count: nextCount,
        expiresAt: now + windowSeconds * 1000,
      });
      return {
        allowed: nextCount <= limit,
        remaining: Math.max(0, limit - nextCount),
      };
    }

    existing.count += 1;
    return {
      allowed: existing.count <= limit,
      remaining: Math.max(0, limit - existing.count),
    };
  }

  async function checkRateLimit(
    scope: string,
    identifier: string,
    limit: number,
    windowSeconds: number,
  ): Promise<RateLimitResult> {
    const key = buildRateLimitKey(scope, identifier, prefix);
    try {
      const redis = await manager.getClient();
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, windowSeconds);
      }
      return {
        allowed: count <= limit,
        remaining: Math.max(0, limit - count),
      };
    } catch (err) {
      console.error(`[Redis] Rate limit check failed for ${scope}, using local fallback:`, err);
      return checkFallbackRateLimit(key, limit, windowSeconds);
    }
  }

  return {
    checkRateLimit,
  };
}

export const defaultRateLimiter = createRateLimiter();
export const checkRateLimit = defaultRateLimiter.checkRateLimit;
