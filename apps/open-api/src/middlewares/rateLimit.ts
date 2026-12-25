import type { Context, MiddlewareHandler } from "hono";
import type { RateLimiter } from "@hono-elplus-admin/redis";
import { TooManyRequestsException } from "../common/exception";
import { getTrustedClientIp } from "../service/client-ip";
import { openApiRateLimiter } from "../service/redis-client";

export interface RateLimitMiddlewareOptions {
  scope: string;
  limit: number;
  windowSeconds: number;
  keyResolver?: (c: Context) => string;
  limiter?: RateLimiter;
}

export function applyRateLimitHeaders(
  c: Context,
  limit: number,
  remaining: number,
  windowSeconds: number,
): void {
  const resetAt = Math.floor(Date.now() / 1000) + windowSeconds;
  c.header("X-RateLimit-Limit", String(limit));
  c.header("X-RateLimit-Remaining", String(Math.max(0, remaining)));
  c.header("X-RateLimit-Reset", String(resetAt));
}

export function createRateLimitMiddleware(
  options: RateLimitMiddlewareOptions,
): MiddlewareHandler {
  const limiter = options.limiter ?? openApiRateLimiter;
  const keyResolver = options.keyResolver ?? ((c) => getTrustedClientIp(c));

  return async (c, next) => {
    const identifier = keyResolver(c);
    const result = await limiter.checkRateLimit(
      options.scope,
      identifier,
      options.limit,
      options.windowSeconds,
    );
    applyRateLimitHeaders(
      c,
      options.limit,
      result.remaining,
      options.windowSeconds,
    );
    if (!result.allowed) {
      throw new TooManyRequestsException();
    }
    await next();
  };
}
