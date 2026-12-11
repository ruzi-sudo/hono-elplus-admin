import type { MiddlewareHandler } from "hono";
import { apiEnvelope, apiLocale, BIZ_CODE } from "@hono-elplus-admin/shared";

/**
 * 第三方开放平台 API Key 鉴权中间件
 * 支持 Header: X-API-Key 或 Authorization: Bearer <api-key>
 */
export function createApiKeyAuth(getAllowedKeys: () => string[]): MiddlewareHandler {
  return async (c, next) => {
    const allowedKeys = getAllowedKeys();
    const headerKey =
      c.req.header("x-api-key") ??
      c.req
        .header("authorization")
        ?.replace(/^Bearer\s+/i, "")
        .trim();

    if (!headerKey || allowedKeys.length === 0 || !allowedKeys.includes(headerKey)) {
      return c.json(
        apiEnvelope(
          BIZ_CODE.UNAUTHORIZED,
          c.get("requestId") as string,
          apiLocale(c.req.header("accept-language"), "en")
        ),
        401
      );
    }

    await next();
  };
}
