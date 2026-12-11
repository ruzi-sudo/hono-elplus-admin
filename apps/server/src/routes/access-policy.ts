import type { MiddlewareHandler } from "hono";
import { matchedRoutes } from "hono/route";
import { authMiddleware } from "../middlewares/auth";
import { requireApiPermission } from "../middlewares/rbac";

/** Explicit public endpoints. Adding a business route never makes it public implicitly. */
export const publicRoutes = new Set([
  "GET /api/health",
  "GET /api/ready",
  "GET /api/docs",
  "GET /api/docs/openapi.json",
  "POST /api/login",
  "POST /api/register",
  "POST /api/refresh-token"
]);

/** Business endpoints requiring both a valid session and API authorization. */
export const permissionRoutes = new Set([
  ...[
    "/list-all-role",
    "/role-api-permissions",
    "/role-api-permissions/roles",
    "/get-async-routes",
    "/get-map-info",
    "/mine"
  ].map(path => `GET /api${path}`),
  ...[
    "/user",
    "/user/create",
    "/user/update",
    "/user/delete",
    "/user/batch-delete",
    "/user/reset-password",
    "/list-role-ids",
    "/role",
    "/role/create",
    "/role/update",
    "/role/delete",
    "/role/save-menu",
    "/role-menu",
    "/role-menu-ids",
    "/role-api-permission-ids",
    "/role/save-api-permissions",
    "/role-api-permissions/create",
    "/role-api-permissions/update",
    "/menu",
    "/menu/create",
    "/menu/update",
    "/menu/delete",
    "/online-logs",
    "/online-logs/force-offline",
    "/login-logs",
    "/login-logs/delete",
    "/login-logs/clear",
    "/system-logs",
    "/system-logs-detail",
    "/system-logs/delete",
    "/system-logs/clear",
    "/logout",
    "/mine/update",
    "/mine/reset-password",
    "/get-card-list"
  ].map(path => `POST /api${path}`)
]);

/** Fail startup on unclassified endpoints or stale policy entries, excluding middleware. */
export function assertRoutePolicies(
  routes: readonly { method: string; path: string }[],
  middlewareRoutes: readonly { method: string; path: string }[] = []
): void {
  const middleware = new Set(middlewareRoutes);
  for (const route of routes) {
    if (route.method === "ALL" && !middleware.has(route)) {
      throw new Error(`Method-wide routes require explicit access classification: ${route.path}`);
    }
    if (route.method !== "ALL" && route.path.includes("*")) {
      throw new Error(
        `Wildcard business routes require explicit access classification: ${route.path}`
      );
    }
  }
  const actual = new Set(
    routes
      .filter(route => route.method !== "ALL")
      .map(route => `${route.method.toUpperCase()} ${route.path}`)
  );
  for (const key of actual) {
    if (!publicRoutes.has(key) && !permissionRoutes.has(key)) {
      throw new Error(`Missing route access policy: ${key}`);
    }
  }
  for (const key of [...publicRoutes, ...permissionRoutes]) {
    if (!actual.has(key)) throw new Error(`Stale route access policy: ${key}`);
    if (publicRoutes.has(key) && permissionRoutes.has(key)) {
      throw new Error(`Conflicting route access policy: ${key}`);
    }
  }
}

/** Apply declared policies before validators and handlers; unknown URLs retain normal 404 semantics. */
export const accessPolicyMiddleware: MiddlewareHandler = async (c, next) => {
  const method = c.req.method === "HEAD" ? "GET" : c.req.method;
  // Matching is complete before middleware runs; routePath still points at this middleware.
  const routes = matchedRoutes(c).filter(route => route.method === method);
  if (
    routes.some(
      route =>
        !publicRoutes.has(`${method} ${route.path}`) &&
        !permissionRoutes.has(`${method} ${route.path}`)
    )
  ) {
    return c.notFound();
  }
  const protectedPaths = [
    ...new Set(
      routes
        .filter(route => permissionRoutes.has(`${method} ${route.path}`))
        .map(route => route.path)
    )
  ];
  if (protectedPaths.length === 0) return next();
  await authMiddleware(c, async () => {
    for (const path of protectedPaths) {
      await requireApiPermission(path)(c, async () => {});
    }
    await next();
  });
};
