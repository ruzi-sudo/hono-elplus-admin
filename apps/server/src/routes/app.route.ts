import { OpenAPIHono } from "@hono/zod-openapi";
import { success } from "../common/response";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { timeout } from "hono/timeout";
import { route as authRoute } from "./auth/auth.handlers";
import { route as userRoute } from "./user/user.handlers";
import { route as roleRoute } from "./role/role.handlers";
import { route as menuRoute } from "./menu/menu.handlers";
import { route as monitorRoute } from "./monitor/monitor.handlers";
import { route as dashboardRoute } from "./dashboard/dashboard.handlers";
import { accessPolicyMiddleware, assertRoutePolicies } from "./access-policy";
import { systemLogMiddleware } from "../middlewares/systemLog";
import { errorHandler } from "../middlewares/error";
import { requestContextMiddleware } from "../middlewares/request-context";
import { setupOpenapi } from "../common/openapi";
import { checkReadiness } from "../service/readiness.service";
import { apiEnvelope, apiLocale, BIZ_CODE } from "@hono-elplus-admin/shared";
import { env } from "../env";
const app = new OpenAPIHono<{ Variables: { requestId: string } }>().basePath("/api");

// Request ID, Security Headers, Body Limit & Timeout
app.use("*", requestContextMiddleware("server"));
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
          apiLocale(c.req.header("accept-language"))
        ),
        413
      )
  })
);
app.use("*", timeout(15_000));
app.onError(errorHandler);

// CORS (from CORS_ORIGINS env, comma-separated)
const corsOrigins = env.CORS_ORIGINS;

app.use(
  "*",
  cors({
    origin: corsOrigins,
    credentials: true,
    maxAge: 600,
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
    exposeHeaders: ["X-Request-Id"]
  })
);
app.use("*", systemLogMiddleware);
app.use("*", accessPolicyMiddleware);
// Preserve registration identity: a later app.all("*") is a business route, not middleware.
const middlewareRoutes = app.routes.slice();

// Health check probe (no auth required)
app.get("/health", c =>
  c.json(success(c, { service: "server", status: "ok", timestamp: new Date().toISOString() }))
);

// Auth routes (no auth required)
app.get("/ready", async c => {
  await checkReadiness();
  return c.json(success(c, { status: "ready" }));
});
app.route("/", authRoute);

app.route("/", userRoute);
app.route("/", roleRoute);
app.route("/", menuRoute);
app.route("/", monitorRoute);
app.route("/", dashboardRoute);

// 404
app.notFound(c =>
  c.json(
    apiEnvelope(
      BIZ_CODE.NOT_FOUND,
      c.get("requestId") as string,
      apiLocale(c.req.header("accept-language"))
    ),
    404
  )
);

// Error handler

// OpenAPI docs
setupOpenapi(app, "PureAdmin API", "7.0.0");
assertRoutePolicies(app.routes, middlewareRoutes);

export { app, middlewareRoutes };
