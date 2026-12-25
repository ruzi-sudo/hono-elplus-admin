import type { MiddlewareHandler } from "hono";
import {
  ForbiddenException,
  UnauthorizedException,
  UnsupportedMediaTypeException,
} from "../common/exception";
import type { AuthenticatedOpenApiApp } from "../types/hono";

/**
 * 校验受保护开放接口的细粒度 Scope 权限（支持显式 scope 或通配符 `*`）。
 */
export function requireScope(scope: string): MiddlewareHandler {
  return async (c, next) => {
    const app = c.get("openApiApp") as AuthenticatedOpenApiApp | undefined;
    if (!app) {
      throw new UnauthorizedException("Authentication required");
    }
    if (!app.scopes.has(scope) && !app.scopes.has("*")) {
      throw new ForbiddenException("Insufficient scope for this endpoint");
    }
    await next();
  };
}

/**
 * 强制 JSON 写请求携带 application/json，防非预期 MIME 解析与简单表单跨站提交。
 */
export const requireJsonContentType: MiddlewareHandler = async (c, next) => {
  const contentType = c.req.header("content-type")?.toLowerCase() || "";
  if (!contentType.includes("application/json")) {
    throw new UnsupportedMediaTypeException();
  }
  await next();
};
