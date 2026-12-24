import type { Context } from "hono";
import { ForbiddenException } from "./exception";

const DEFAULT_DEV_CORS_ORIGINS = [
  "http://localhost:8848",
  "http://127.0.0.1:8848",
];

export function resolveCorsOrigins(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const configured = env.CORS_ORIGINS?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (configured && configured.length > 0) {
    return configured;
  }
  return env.NODE_ENV === "production" ? [] : DEFAULT_DEV_CORS_ORIGINS;
}

function parseHeaderOrigin(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.toLowerCase() === "null") return "null";
  try {
    return new URL(trimmed).origin;
  } catch {
    return "invalid";
  }
}

function collectAllowedRequestOrigins(
  c: Context,
  extraAllowedOrigins: readonly string[] = [],
  env: NodeJS.ProcessEnv = process.env,
): Set<string> {
  const origins = new Set<string>(extraAllowedOrigins);
  try {
    origins.add(new URL(c.req.url).origin);
  } catch {
    /* ignore malformed request url */
  }

  const host = c.req.header("host")?.trim();
  if (host) {
    const trustedProxy = env.TRUST_PROXY === "true";
    const forwardedProto = trustedProxy
      ? c.req.header("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase()
      : undefined;
    const scheme =
      forwardedProto === "https" || forwardedProto === "http"
        ? forwardedProto
        : (() => {
            try {
              return new URL(c.req.url).protocol.replace(":", "");
            } catch {
              return "http";
            }
          })();
    try {
      origins.add(new URL(`${scheme}://${host}`).origin);
    } catch {
      /* ignore invalid host header */
    }
  }

  return origins;
}

export interface CookieCsrfCheckOptions {
  requireJsonContentType?: boolean;
  allowedOrigins?: readonly string[];
  allowSameSite?: boolean;
  env?: NodeJS.ProcessEnv;
}

/**
 * 校验依赖浏览器的 Cookie 认证写请求（如刷新令牌、文档登录/登出），防止跨站与同站子域 CSRF。
 */
export function assertValidCookieRequest(
  c: Context,
  options: CookieCsrfCheckOptions = {},
): void {
  const env = options.env ?? process.env;

  if (options.requireJsonContentType) {
    const contentType = c.req.header("content-type")?.toLowerCase() || "";
    if (!contentType.includes("application/json")) {
      throw new ForbiddenException(
        "JSON Content-Type is required for cookie-authenticated requests",
      );
    }
  }

  const secFetchSite = c.req.header("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite) {
    const allowedFetchSites = options.allowSameSite
      ? new Set(["same-origin", "same-site", "none"])
      : new Set(["same-origin", "none"]);
    if (!allowedFetchSites.has(secFetchSite)) {
      throw new ForbiddenException("Cross-site request blocked");
    }
  }

  const originHeader = parseHeaderOrigin(c.req.header("origin"));
  const refererOrigin =
    originHeader === null ? parseHeaderOrigin(c.req.header("referer")) : null;
  const effectiveOrigin = originHeader ?? refererOrigin;

  if (effectiveOrigin !== null) {
    const allowedOrigins = collectAllowedRequestOrigins(
      c,
      options.allowedOrigins,
      env,
    );
    if (
      effectiveOrigin === "null" ||
      effectiveOrigin === "invalid" ||
      !allowedOrigins.has(effectiveOrigin)
    ) {
      throw new ForbiddenException("Invalid request origin");
    }
  }
}
