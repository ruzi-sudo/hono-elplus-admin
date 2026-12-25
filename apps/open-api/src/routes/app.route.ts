import { OpenAPIHono } from "@hono/zod-openapi";
import type { RateLimiter, RedisClientManager } from "@hono-elplus-admin/redis";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { timeout } from "hono/timeout";
import {
  HSTS_MAX_AGE_HEADER,
  OPEN_API_BASE_PATH,
  OPEN_API_CORS_ALLOW_HEADERS,
  OPEN_API_CORS_EXPOSE_HEADERS,
  OPEN_API_CORS_METHODS,
  OPEN_API_DOC_TITLE,
  OPEN_API_DOC_VERSION,
  OPEN_API_PUBLIC_DOC_MACHINE_PATHS,
  OPEN_API_RATE_LIMITS,
  OPEN_API_REQUEST_TIMEOUT_MS,
} from "../common/constants";
import {
  isOpenApiDocsEnabled,
  resolveOpenApiCorsOrigins,
} from "../common/docs-toggle";
import { setupOpenapi } from "../common/openapi";
import { validatorParamsHook } from "../common/validator";
import { errorHandler } from "../middlewares/error";
import {
  createHmacAuthMiddleware,
  type HmacAuthOptions,
} from "../middlewares/hmacAuth";
import { createRateLimitMiddleware } from "../middlewares/rateLimit";
import { requestLoggerMiddleware } from "../middlewares/requestLogger";
import {
  requireJsonContentType,
  requireScope,
} from "../middlewares/requireScope";
import type { OpenApiEnv } from "../types/hono";
import { route as announcementsRoute } from "./announcements/announcements.handlers";
import { route as echoRoute } from "./echo/echo.handlers";
import { createSystemRoute } from "./system/system.handlers";

export interface CreateOpenApiAppOptions {
  hmacAuth?: HmacAuthOptions;
  disableGlobalRateLimit?: boolean;
  redisManager?: RedisClientManager;
  rateLimiter?: RateLimiter;
}

export function createOpenApiApp(options: CreateOpenApiAppOptions = {}) {
  const app = new OpenAPIHono<OpenApiEnv>({
    defaultHook: validatorParamsHook,
  }).basePath(OPEN_API_BASE_PATH);

  // 1. 请求追踪与日志脱敏（防日志注入，自动跳过只读文档路径）
  app.use("*", requestLoggerMiddleware);

  // 2. 仅在文档开关开启时，为机器可读只读规范接口放行跨源读取（无凭证）
  app.use("*", async (c, next) => {
    await next();
    if (
      isOpenApiDocsEnabled() &&
      OPEN_API_PUBLIC_DOC_MACHINE_PATHS.has(c.req.path)
    ) {
      c.res.headers.set("Cross-Origin-Resource-Policy", "cross-origin");
    }
  });

  // 3. 安全响应头基线
  app.use(
    "*",
    secureHeaders({
      xFrameOptions: "DENY",
      xContentTypeOptions: "nosniff",
      referrerPolicy: "no-referrer",
      crossOriginOpenerPolicy: "same-origin",
      crossOriginResourcePolicy: "same-origin",
      strictTransportSecurity:
        process.env.NODE_ENV === "production" ? HSTS_MAX_AGE_HEADER : false,
      permissionsPolicy: {
        camera: [],
        microphone: [],
        geolocation: [],
      },
    }),
  );

  // 4. 严格 CORS：默认拒绝任意浏览器跨域，且永不开启 credentials 与通配符组合
  const apiCorsMiddleware = cors({
    origin: (origin) => {
      const allowed = resolveOpenApiCorsOrigins();
      return allowed.includes(origin) ? origin : "";
    },
    credentials: false,
    allowMethods: [...OPEN_API_CORS_METHODS],
    allowHeaders: [...OPEN_API_CORS_ALLOW_HEADERS],
    exposeHeaders: [...OPEN_API_CORS_EXPOSE_HEADERS],
    maxAge: 600,
  });
  app.use("*", (c, next) => {
    if (
      isOpenApiDocsEnabled() &&
      OPEN_API_PUBLIC_DOC_MACHINE_PATHS.has(c.req.path)
    ) {
      return next();
    }
    return apiCorsMiddleware(c, next);
  });

  // 5. 请求处理超时保护（防慢请求耗尽工作线程）
  app.use(
    "*",
    timeout(
      OPEN_API_REQUEST_TIMEOUT_MS,
      () => new HTTPException(504, { message: "Request timeout" }),
    ),
  );

  // 6. 全局来源 IP 兜底限流
  if (!options.disableGlobalRateLimit) {
    app.use(
      "*",
      createRateLimitMiddleware({
        scope: "openapi:global-ip",
        limit: OPEN_API_RATE_LIMITS.globalIp.max,
        windowSeconds: OPEN_API_RATE_LIMITS.globalIp.windowSeconds,
        limiter: options.rateLimiter,
      }),
    );
  }

  // 7. 公开匿名端点（叠加更严格的公开 IP 限流）
  const publicRateLimit = createRateLimitMiddleware({
    scope: "openapi:public-ip",
    limit: OPEN_API_RATE_LIMITS.publicIp.max,
    windowSeconds: OPEN_API_RATE_LIMITS.publicIp.windowSeconds,
    limiter: options.rateLimiter,
  });
  app.use("/health", publicRateLimit);
  app.use("/meta", publicRateLimit);
  app.use("/announcements", publicRateLimit);
  app.route("/", createSystemRoute(options.redisManager));
  app.route("/", announcementsRoute);

  // 8. 受保护开放端点（Content-Type 校验 → HMAC 签名 + 防重放 + IP 白名单 + AppKey 限流 → Scope 鉴权）
  const hmacAuth = createHmacAuthMiddleware({
    redisManager: options.redisManager,
    rateLimiter: options.rateLimiter,
    ...options.hmacAuth,
  });
  app.use(
    "/echo",
    requireJsonContentType,
    hmacAuth,
    requireScope("echo:write"),
  );
  app.route("/", echoRoute);

  // 9. 404 与全局脱敏异常处理
  app.notFound((c) =>
    c.json(
      {
        code: 404,
        message: "Not found",
      },
      404,
    ),
  );
  app.onError(errorHandler);

  // 10. OpenAPI 3.1 / Scalar 文档与 llms.txt（实时受 OPEN_API_ENABLE_DOCS 门控）
  setupOpenapi(app, OPEN_API_DOC_TITLE, OPEN_API_DOC_VERSION);

  return app;
}
