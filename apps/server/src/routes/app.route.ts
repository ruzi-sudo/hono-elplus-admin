import { OpenAPIHono } from "@hono/zod-openapi";
import type { Context, Next } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { resolveDocsAuthConfig } from "../common/docs-auth";
import { setupOpenapi } from "../common/openapi";
import { authMiddleware } from "../middlewares/auth";
import { errorHandler } from "../middlewares/error";
import { requireApiPermission } from "../middlewares/rbac";
import { requestLoggerMiddleware } from "../middlewares/requestLogger";
import { systemLogMiddleware } from "../middlewares/systemLog";
import { route as authRoute } from "./auth/auth.handlers";
import { route as dashboardRoute } from "./dashboard/dashboard.handlers";
import { route as menuRoute } from "./menu/menu.handlers";
import { route as monitorRoute } from "./monitor/monitor.handlers";
import { route as roleRoute } from "./role/role.handlers";
import { route as userRoute } from "./user/user.handlers";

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

const app = new OpenAPIHono().basePath("/api/v1");

const auditDeleteOnly = (c: Context, next: Next) =>
  c.req.method === "DELETE" ? systemLogMiddleware(c, next) : next();

// Security headers
app.use(
  "*",
  secureHeaders({
    xFrameOptions: "DENY",
    xContentTypeOptions: "nosniff",
    referrerPolicy: "strict-origin-when-cross-origin",
    crossOriginOpenerPolicy: "same-origin-allow-popups",
    crossOriginResourcePolicy: "same-origin",
    strictTransportSecurity:
      process.env.NODE_ENV === "production"
        ? "max-age=31536000; includeSubDomains"
        : false,
    permissionsPolicy: {
      camera: [],
      microphone: [],
      geolocation: [],
    },
  }),
);

// CORS
app.use(
  "*",
  cors({
    origin: (origin) => {
      const allowed = resolveCorsOrigins();
      return allowed.includes(origin) ? origin : "";
    },
    credentials: true,
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: [
      "Content-Type",
      "Authorization",
      "X-Client-Public-IP",
      "X-Request-Id",
    ],
    exposeHeaders: [
      "Location",
      "X-RateLimit-Limit",
      "X-RateLimit-Remaining",
      "X-RateLimit-Reset",
    ],
  }),
);

// Request / response diagnostic log
app.use("*", requestLoggerMiddleware);

// Auth routes (sessions/registrations/tokens are public; deleting current session is authenticated & self-scoped)
app.use("/auth/sessions/current", authMiddleware);
app.route("/", authRoute);

// Protected routes - users
app.use(
  "/users/*",
  authMiddleware,
  systemLogMiddleware,
  requireApiPermission(),
);
app.route("/", userRoute);

// Protected routes - roles & api permissions
app.use(
  "/roles/*",
  authMiddleware,
  systemLogMiddleware,
  requireApiPermission(),
);
app.use(
  "/api-permissions/*",
  authMiddleware,
  systemLogMiddleware,
  requireApiPermission(),
);
app.route("/", roleRoute);

// Protected routes - menus & dynamic routes
app.use(
  "/menus/*",
  authMiddleware,
  systemLogMiddleware,
  requireApiPermission(),
);
// Dynamic routes endpoint is authenticated & self-scoped to current user's roles
app.use("/routes", authMiddleware);
app.route("/", menuRoute);

// Protected routes - monitor (audit destructive DELETE calls while skipping GET readers to avoid recursion)
app.use(
  "/online-users/*",
  authMiddleware,
  auditDeleteOnly,
  requireApiPermission(),
);
app.use(
  "/login-logs/*",
  authMiddleware,
  auditDeleteOnly,
  requireApiPermission(),
);
app.use(
  "/system-logs/*",
  authMiddleware,
  auditDeleteOnly,
  requireApiPermission(),
);
app.route("/", monitorRoute);

// Protected routes - dashboard & profile
app.use("/dashboard/*", authMiddleware, requireApiPermission());
app.use(
  "/profile/*",
  authMiddleware,
  systemLogMiddleware,
  requireApiPermission(),
);
app.route("/", dashboardRoute);

// 404 handler
app.notFound((c) =>
  c.json(
    {
      code: 404,
      message: "Not found",
    },
    404,
  ),
);

// Global error handler
app.onError(errorHandler);

// OpenAPI docs (password-protected; disabled by default in production unless ENABLE_DOCS=true)
if (resolveDocsAuthConfig().enabled) {
  setupOpenapi(app, "PureAdmin API", "7.0.0");
}

export { app };
