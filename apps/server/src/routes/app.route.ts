import { OpenAPIHono } from "@hono/zod-openapi";
import type { Context, Next } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import {
  API_BASE_PATH,
  API_DOC_TITLE,
  API_DOC_VERSION,
  CORS_ALLOW_HEADERS,
  CORS_ALLOW_METHODS,
  CORS_EXPOSE_HEADERS,
  HSTS_MAX_AGE_HEADER,
  LLMS_PUBLIC_PATHS,
} from "../common/constants";
import { resolveCorsOrigins } from "../common/csrf";
import { isApiDocsEnabled } from "../common/docs-auth";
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

export { resolveCorsOrigins };

const app = new OpenAPIHono().basePath(API_BASE_PATH);

const auditDeleteOnly = (c: Context, next: Next) =>
  c.req.method === "DELETE" ? systemLogMiddleware(c, next) : next();

const LLMS_PUBLIC_PATH_SET: ReadonlySet<string> = new Set(LLMS_PUBLIC_PATHS);

// Public llms.txt endpoints allow cross-origin AI agent reads without credentials
// Registered before secureHeaders so its post-next header override runs after secureHeaders sets same-origin.
app.use("*", async (c, next) => {
  await next();
  if (isApiDocsEnabled() && LLMS_PUBLIC_PATH_SET.has(c.req.path)) {
    c.res.headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  }
});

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
      process.env.NODE_ENV === "production" ? HSTS_MAX_AGE_HEADER : false,
    permissionsPolicy: {
      camera: [],
      microphone: [],
      geolocation: [],
    },
  }),
);

// CORS (skip credentials-bound CORS for public llms.txt which sets Access-Control-Allow-Origin: *)
const apiCorsMiddleware = cors({
  origin: (origin) => {
    const allowed = resolveCorsOrigins();
    return allowed.includes(origin) ? origin : "";
  },
  credentials: true,
  allowMethods: [...CORS_ALLOW_METHODS],
  allowHeaders: [...CORS_ALLOW_HEADERS],
  exposeHeaders: [...CORS_EXPOSE_HEADERS],
});
app.use("*", (c, next) => {
  if (isApiDocsEnabled() && LLMS_PUBLIC_PATH_SET.has(c.req.path)) {
    return next();
  }
  return apiCorsMiddleware(c, next);
});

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

// OpenAPI docs (password-protected; runtime-gated by ENABLE_DOCS, disabled by default in production)
setupOpenapi(app, API_DOC_TITLE, API_DOC_VERSION);

export { app };
