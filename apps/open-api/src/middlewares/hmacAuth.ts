import type { MiddlewareHandler } from "hono";
import {
  buildRateLimitKey,
  type RateLimiter,
  type RedisClientManager,
} from "@hono-elplus-admin/redis";
import {
  APP_KEY_HEADER,
  APP_KEY_PATTERN,
  APP_NONCE_HEADER,
  APP_NONCE_PATTERN,
  APP_SIGNATURE_HEADER,
  APP_SIGNATURE_PATTERN,
  APP_TIMESTAMP_HEADER,
  OPEN_API_RATE_LIMITS,
} from "../common/constants";
import {
  ForbiddenException,
  TooManyRequestsException,
  UnauthorizedException,
} from "../common/exception";
import {
  buildCanonicalString,
  canonicalizeQuery,
  computeHmacSignature,
  loadOpenApiApps,
  resolveSignatureWindowSeconds,
  sha256Hex,
  verifySignatureConstantTime,
  type OpenApiAppConfig,
} from "../common/signature";
import { getTrustedClientIp } from "../service/client-ip";
import {
  openApiRateLimiter,
  openApiRedisManager,
} from "../service/redis-client";
import { defaultReplayGuard, type ReplayGuard } from "../service/replay-guard";
import { applyRateLimitHeaders } from "./rateLimit";

const AUTH_FAIL_SCOPE = "openapi:auth-fail";
const MAX_LOCAL_AUTH_FAIL_ENTRIES = 10_000;

export interface HmacAuthOptions {
  appsResolver?: () => Map<string, OpenApiAppConfig>;
  replayGuard?: ReplayGuard;
  rateLimiter?: RateLimiter;
  redisManager?: RedisClientManager;
  nowSeconds?: () => number;
}

interface LocalFailBucket {
  count: number;
  expiresAt: number;
}

export function createHmacAuthMiddleware(
  options: HmacAuthOptions = {},
): MiddlewareHandler {
  const appsResolver = options.appsResolver ?? (() => loadOpenApiApps());
  const replayGuard = options.replayGuard ?? defaultReplayGuard;
  const rateLimiter = options.rateLimiter ?? openApiRateLimiter;
  const redisManager = options.redisManager ?? openApiRedisManager;
  const nowSeconds =
    options.nowSeconds ?? (() => Math.floor(Date.now() / 1000));
  const localFailBuckets = new Map<string, LocalFailBucket>();

  function getLocalFailCount(ip: string): number {
    const bucket = localFailBuckets.get(ip);
    if (!bucket || bucket.expiresAt <= Date.now()) {
      localFailBuckets.delete(ip);
      return 0;
    }
    return bucket.count;
  }

  function recordLocalFailure(ip: string, windowSeconds: number): number {
    const now = Date.now();
    const existing = localFailBuckets.get(ip);
    if (!existing || existing.expiresAt <= now) {
      if (localFailBuckets.size >= MAX_LOCAL_AUTH_FAIL_ENTRIES) {
        const oldestKey = localFailBuckets.keys().next().value;
        if (oldestKey) localFailBuckets.delete(oldestKey);
      }
      localFailBuckets.set(ip, {
        count: 1,
        expiresAt: now + windowSeconds * 1000,
      });
      return 1;
    }
    existing.count += 1;
    return existing.count;
  }

  async function isIpBlockedByAuthFailures(ip: string): Promise<boolean> {
    const { max } = OPEN_API_RATE_LIMITS.authFailureIp;
    const key = buildRateLimitKey(AUTH_FAIL_SCOPE, ip);
    try {
      const redis = await redisManager.getClient();
      const current = Number((await redis.get(key)) ?? "0");
      return Number.isFinite(current) && current >= max;
    } catch {
      return getLocalFailCount(ip) >= max;
    }
  }

  async function recordAuthFailure(ip: string): Promise<void> {
    const { max, windowSeconds } = OPEN_API_RATE_LIMITS.authFailureIp;
    const key = buildRateLimitKey(AUTH_FAIL_SCOPE, ip);
    try {
      const redis = await redisManager.getClient();
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, windowSeconds);
      }
      if (count > max) {
        throw new TooManyRequestsException(
          "Too many failed authentication attempts, please try again later",
        );
      }
    } catch (err) {
      if (err instanceof TooManyRequestsException) throw err;
      const count = recordLocalFailure(ip, windowSeconds);
      if (count > max) {
        throw new TooManyRequestsException(
          "Too many failed authentication attempts, please try again later",
        );
      }
    }
  }

  return async (c, next) => {
    const clientIp = getTrustedClientIp(c);
    if (await isIpBlockedByAuthFailures(clientIp)) {
      throw new TooManyRequestsException(
        "Too many failed authentication attempts, please try again later",
      );
    }

    const appKey = c.req.header(APP_KEY_HEADER)?.trim() || "";
    const timestampRaw = c.req.header(APP_TIMESTAMP_HEADER)?.trim() || "";
    const nonce = c.req.header(APP_NONCE_HEADER)?.trim() || "";
    const providedSignature = c.req.header(APP_SIGNATURE_HEADER)?.trim() || "";

    if (!appKey || !timestampRaw || !nonce || !providedSignature) {
      await recordAuthFailure(clientIp);
      throw new UnauthorizedException("Missing required signature headers");
    }

    if (
      !APP_KEY_PATTERN.test(appKey) ||
      !APP_NONCE_PATTERN.test(nonce) ||
      !APP_SIGNATURE_PATTERN.test(providedSignature.toLowerCase()) ||
      !/^\d{9,12}$/.test(timestampRaw)
    ) {
      await recordAuthFailure(clientIp);
      throw new UnauthorizedException("Malformed signature headers");
    }

    const timestamp = Number(timestampRaw);
    const windowSeconds = resolveSignatureWindowSeconds();
    const skew = Math.abs(nowSeconds() - timestamp);
    if (!Number.isSafeInteger(timestamp) || skew > windowSeconds) {
      await recordAuthFailure(clientIp);
      throw new UnauthorizedException("Request timestamp expired");
    }

    const apps = appsResolver();
    const appConfig = apps.get(appKey);
    if (!appConfig || !appConfig.enabled) {
      await recordAuthFailure(clientIp);
      throw new UnauthorizedException("Invalid credentials or signature");
    }

    if (appConfig.allowedIps.size > 0 && !appConfig.allowedIps.has(clientIp)) {
      throw new ForbiddenException("Client IP is not allowed for this app");
    }

    const method = c.req.method.toUpperCase();
    const parsedUrl = new URL(c.req.url);
    const canonicalQuery = canonicalizeQuery(parsedUrl);
    const rawBody =
      method === "GET" || method === "HEAD"
        ? new Uint8Array(0)
        : new Uint8Array(await c.req.raw.clone().arrayBuffer());
    const bodySha256 = sha256Hex(rawBody);

    const canonicalString = buildCanonicalString({
      timestamp: timestampRaw,
      nonce,
      method,
      pathname: parsedUrl.pathname,
      canonicalQuery,
      bodySha256,
    });
    const expectedSignature = computeHmacSignature(
      appConfig.secret,
      canonicalString,
    );

    if (!verifySignatureConstantTime(providedSignature, expectedSignature)) {
      await recordAuthFailure(clientIp);
      throw new UnauthorizedException("Invalid request signature");
    }

    // 验签通过后再消费 Nonce，防止未授权攻击者使用随机签名灌爆 Nonce 存储
    const nonceTtlSeconds = windowSeconds * 2;
    const isFreshNonce = await replayGuard.consumeNonce(
      appKey,
      nonce,
      nonceTtlSeconds,
    );
    if (!isFreshNonce) {
      await recordAuthFailure(clientIp);
      throw new UnauthorizedException("Request nonce has already been used");
    }

    const appRate = await rateLimiter.checkRateLimit(
      "openapi:app",
      appKey,
      appConfig.rateLimitPerMinute,
      OPEN_API_RATE_LIMITS.defaultAppKey.windowSeconds,
    );
    applyRateLimitHeaders(
      c,
      appConfig.rateLimitPerMinute,
      appRate.remaining,
      OPEN_API_RATE_LIMITS.defaultAppKey.windowSeconds,
    );
    if (!appRate.allowed) {
      throw new TooManyRequestsException();
    }

    c.set("openApiApp", {
      appKey: appConfig.appKey,
      name: appConfig.name,
      scopes: appConfig.scopes,
    });
    c.set("requestBodySha256", bodySha256);

    await next();
  };
}
