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

export function createRateLimiter(options: RateLimiterOptions = {}): RateLimiter {
  const manager = options.manager ?? defaultRedisManager;
  const prefix = options.keyPrefix ?? 'ratelimit';

  async function checkRateLimit(
    scope: string,
    identifier: string,
    limit: number,
    windowSeconds: number,
  ): Promise<RateLimitResult> {
    try {
      const redis = await manager.getClient();
      const key = buildRateLimitKey(scope, identifier, prefix);
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, windowSeconds);
      }
      return {
        allowed: count <= limit,
        remaining: Math.max(0, limit - count),
      };
    } catch (err) {
      console.error(`[Redis] Rate limit check failed for ${scope}:`, err);
      return { allowed: true, remaining: limit };
    }
  }

  return {
    checkRateLimit,
  };
}

export const defaultRateLimiter = createRateLimiter();
export const checkRateLimit = defaultRateLimiter.checkRateLimit;
