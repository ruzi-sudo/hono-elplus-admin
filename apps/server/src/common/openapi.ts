import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Env, Schema } from "hono";
import { apiReference } from "@scalar/hono-api-reference";

/**
 * 注册 OpenAPI 3.1 文档与 Scalar API Reference 调试页
 */
export function setupOpenapi<E extends Env, S extends Schema, P extends string>(
  app: OpenAPIHono<E, S, P>,
  title: string,
  version: string
) {
  app.openAPIRegistry.registerComponent("securitySchemes", "BearerAuth", {
    type: "http",
    scheme: "bearer",
    bearerFormat: "Token",
    description: "Better Auth Session Bearer Token"
  });

  app.doc31("/docs/openapi.json", () => ({
    openapi: "3.1.0",
    info: {
      title,
      version,
      description: `${title} API Reference`
    },
    servers: [{ url: "/api", description: "API v1" }],
    security: [{ BearerAuth: [] }]
  }));

  app.get(
    "/docs",
    apiReference({
      pageTitle: `${title} | Hono ElPlus Admin`,
      theme: "solarized",
      metaData: {
        title: `${title} | Hono ElPlus Admin`,
        description: `${title} 管理后台 API 文档，使用 Better Auth Bearer Token 进行认证。`
      },
      spec: {
        url: "/api/docs/openapi.json"
      },
      defaultHttpClient: {
        targetKey: "js",
        clientKey: "fetch"
      }
    })
  );
}
