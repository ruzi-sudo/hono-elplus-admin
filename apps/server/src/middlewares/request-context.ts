import crypto from "node:crypto";
import type { MiddlewareHandler } from "hono";
import { apiLocale, apiVary, logEvent, validRequestId } from "@hono-elplus-admin/shared";

/** Outermost request context; all JSON API results share locale, identity and access logging. */
export function requestContextMiddleware(serviceName: string): MiddlewareHandler {
  return async (c, next) => {
    const upstream = c.req.header("x-request-id");
    const requestId = validRequestId(upstream) ? upstream! : crypto.randomUUID();
    const locale = apiLocale(c.req.header("accept-language"));
    const start = performance.now();
    c.set("requestId", requestId);
    c.header("X-Request-Id", requestId);
    c.header("Content-Language", locale === "en" ? "en" : "zh-CN");
    c.header("Vary", apiVary(c.res.headers.get("Vary")));
    try {
      await next();
    } finally {
      c.header("Vary", apiVary(c.res.headers.get("Vary")));
      logEvent(
        serviceName,
        "http.request",
        c.res.status >= 500 ? "error" : c.res.status >= 400 ? "warn" : "info",
        {
          requestId,
          method: c.req.method,
          path: c.req.path,
          status: c.res.status,
          durationMs: Math.round((performance.now() - start) * 100) / 100
        }
      );
    }
  };
}
