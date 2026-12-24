import type { Context } from "hono";
import { resolveTrustedProxyHops } from "../service/ip.service";
import { DEFAULT_DEV_CORS_ORIGINS } from "./constants";
import { ForbiddenException } from "./exception";

function parsePositivePort(value: string | undefined): number | null {
  if (!value) return null;
  const port = Number(value.trim());
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : null;
}

function isLoopbackOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "[::1]" ||
      host === "::1"
    );
  } catch {
    return false;
  }
}

export function resolveCorsOrigins(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const configured = env.CORS_ORIGINS?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (env.NODE_ENV === "production") {
    return configured && configured.length > 0 ? configured : [];
  }

  const origins = new Set<string>(
    configured && configured.length > 0 ? configured : DEFAULT_DEV_CORS_ORIGINS,
  );
  const vitePort = parsePositivePort(env.VITE_PORT);
  if (vitePort) {
    origins.add(`http://localhost:${vitePort}`);
    origins.add(`http://127.0.0.1:${vitePort}`);
  }
  return [...origins];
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

export function resolveForwardedProto(
  forwardedProtoHeader: string | undefined,
  trustedHops: number,
): "http" | "https" | undefined {
  if (!forwardedProtoHeader || trustedHops <= 0) return undefined;
  const protos = forwardedProtoHeader
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item): item is "http" | "https" => item === "http" || item === "https");
  if (protos.length === 0) return undefined;
  const targetIndex = Math.max(0, protos.length - trustedHops);
  return protos[targetIndex];
}

export function isHttpsRequest(
  c: Context,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const trustedHops = resolveTrustedProxyHops(env);
  const forwardedProto = resolveForwardedProto(
    c.req.header("x-forwarded-proto"),
    trustedHops,
  );
  if (forwardedProto) {
    return forwardedProto === "https";
  }
  try {
    return new URL(c.req.url).protocol === "https:";
  } catch {
    return false;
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
    const scheme = isHttpsRequest(c, env) ? "https" : "http";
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
    // In local development, Vite proxy (changeOrigin: true) rewrites Host to the
    // backend port while the browser sends Origin: http://localhost:<vitePort> and
    // Sec-Fetch-Site: same-origin (a browser-enforced forbidden header).
    const isDevLoopbackProxySameOrigin =
      env.NODE_ENV !== "production" &&
      secFetchSite === "same-origin" &&
      isLoopbackOrigin(effectiveOrigin);
    if (
      effectiveOrigin === "null" ||
      effectiveOrigin === "invalid" ||
      (!allowedOrigins.has(effectiveOrigin) && !isDevLoopbackProxySameOrigin)
    ) {
      throw new ForbiddenException("Invalid request origin");
    }
  }
}
