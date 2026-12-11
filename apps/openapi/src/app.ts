import crypto from "node:crypto";
import { OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { timeout } from "hono/timeout";
import { HTTPException } from "hono/http-exception";
import { apiReference } from "@scalar/hono-api-reference";
import {
  apiEnvelope,
  apiLocale,
  apiVary,
  BIZ_CODE,
  logEvent,
  validRequestId,
  isDependencyUnavailable
} from "@hono-elplus-admin/shared";
import { createApiKeyAuth } from "./middlewares/api-key";
import { openapiEnv } from "./env";

const HealthResponseSchema = z.object({
  code: z.number(),
  msg: z.string(),
  requestId: z.string(),
  msgParams: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  data: z.object({
    service: z.string(),
    status: z.literal("ok"),
    timestamp: z.string()
  })
});

const ErrorResponseSchema = z.object({
  code: z.number(),
  msg: z.string(),
  requestId: z.string(),
  msgParams: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  errors: z.array(z.object({ field: z.string(), code: z.string(), msg: z.string() })).optional(),
  data: z.null()
});

const protocolErrors = {
  413: {
    description: "Payload too large",
    content: { "application/json": { schema: ErrorResponseSchema } }
  },
  500: {
    description: "Internal server error",
    content: { "application/json": { schema: ErrorResponseSchema } }
  },
  504: {
    description: "Request timed out",
    content: { "application/json": { schema: ErrorResponseSchema } }
  }
} as const;

const healthRoute = createRoute({
  method: "get",
  path: "/v1/health",
  tags: ["System"],
  summary: "开放平台健康检查",
  responses: {
    ...protocolErrors,
    200: {
      description: "服务正常",
      content: { "application/json": { schema: HealthResponseSchema } }
    }
  }
});

const pingRoute = createRoute({
  method: "get",
  path: "/v1/ping",
  tags: ["Integration"],
  summary: "第三方鉴权连通性测试",
  security: [{ ApiKeyAuth: [] }],
  responses: {
    ...protocolErrors,
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    200: {
      description: "鉴权通过",
      content: {
        "application/json": {
          schema: z.object({
            code: z.number(),
            msg: z.string(),
            requestId: z.string(),
            messageKey: z.string(),
            msgParams: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
            data: z.object({ pong: z.literal(true) })
          })
        }
      }
    }
  }
});

export function createOpenApiApp(getAllowedKeys: () => string[] = () => openapiEnv.apiKeys) {
  const app = new OpenAPIHono<{ Variables: { requestId: string } }>();
  app.use(
    "*",
    cors({
      origin: openapiEnv.corsOrigins,
      allowMethods: ["GET", "OPTIONS"],
      allowHeaders: ["Accept", "Authorization", "Content-Type", "X-API-Key", "X-Request-Id"],
      exposeHeaders: ["X-Request-Id"],
      maxAge: 600
    })
  );
  app.use("*", async (c, next) => {
    const start = performance.now();
    const upstream = c.req.header("x-request-id");
    const requestId = validRequestId(upstream) ? upstream! : crypto.randomUUID();
    c.set("requestId", requestId);
    c.header("X-Request-Id", requestId);
    c.header(
      "Content-Language",
      apiLocale(c.req.header("accept-language"), "en") === "en" ? "en" : "zh-CN"
    );
    c.header("Vary", apiVary(c.res.headers.get("Vary")));
    await next();
    c.header("Vary", apiVary(c.res.headers.get("Vary")));
    if (openapiEnv.nodeEnv !== "test")
      logEvent(
        "openapi",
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
  });
  app.use("*", secureHeaders());
  app.use(
    "*",
    bodyLimit({
      maxSize: 2 * 1024 * 1024,
      onError: c =>
        c.json(
          apiEnvelope(
            BIZ_CODE.PAYLOAD_TOO_LARGE,
            c.get("requestId") as string,
            apiLocale(c.req.header("accept-language"), "en")
          ),
          413
        )
    })
  );
  app.use("*", timeout(15_000));

  app.openAPIRegistry.registerComponent("securitySchemes", "ApiKeyAuth", {
    type: "apiKey",
    in: "header",
    name: "X-API-Key",
    description: "第三方开放平台 API Key"
  });

  app.doc31("/docs/openapi.json", () => ({
    openapi: "3.1.0",
    info: {
      title: "Hono ElPlus OpenAPI",
      version: "1.0.0",
      description: "面向第三方系统集成的开放平台 API"
    },
    servers: [{ url: "../", description: "OpenAPI v1 (relative to the document URL)" }]
  }));

  app.get(
    "/docs",
    apiReference({
      pageTitle: "Hono ElPlus OpenAPI | 开放平台 API",
      theme: "solarized",
      metaData: {
        title: "Hono ElPlus OpenAPI | 开放平台 API",
        description: "Hono ElPlus 开放平台 API 文档，使用 X-API-Key 进行认证。"
      },
      spec: { url: "./docs/openapi.json" }
    })
  );

  app.openapi(healthRoute, (c =>
    c.json(
      apiEnvelope(
        BIZ_CODE.OK,
        c.get("requestId"),
        apiLocale(c.req.header("accept-language"), "en"),
        {},
        {
          service: "openapi",
          status: "ok" as const,
          timestamp: new Date().toISOString()
        }
      ),
      200
    )) as any);

  app.use("/v1/ping", createApiKeyAuth(getAllowedKeys));
  app.notFound(c =>
    c.json(
      apiEnvelope(
        BIZ_CODE.NOT_FOUND,
        c.get("requestId") as string,
        apiLocale(c.req.header("accept-language"), "en")
      ),
      404
    )
  );
  app.onError((error, c) => {
    const status =
      error instanceof HTTPException ? error.status : isDependencyUnavailable(error) ? 503 : 500;
    const code = status;
    logEvent("openapi", "api.error", status >= 500 ? "error" : "warn", {
      requestId: c.get("requestId"),
      path: c.req.path,
      status,
      errorType: error.name
    });
    return c.json(
      apiEnvelope(
        code,
        c.get("requestId") as string,
        apiLocale(c.req.header("accept-language"), "en")
      ),
      status as any
    );
  });
  app.openapi(pingRoute, (c =>
    c.json(
      apiEnvelope(
        BIZ_CODE.OK,
        c.get("requestId"),
        apiLocale(c.req.header("accept-language"), "en"),
        {},
        { pong: true as const }
      ),
      200
    )) as any);

  return app;
}

export const app = createOpenApiApp();
