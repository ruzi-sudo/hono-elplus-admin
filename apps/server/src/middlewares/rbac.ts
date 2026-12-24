import type { Context, Next } from "hono";
import { matchedRoutes } from "hono/route";
import { and, eq } from "drizzle-orm";
import { SYSTEM_ADMIN_ROLE_CODE } from "../common/constants";
import { ForbiddenException } from "../common/exception";
import { getDb } from "../db";
import {
  sysApiPermissions,
  sysPages,
  sysRoleApiPermissions,
  sysRolePages,
  sysRoles,
  sysUsers,
} from "../db/schema";
import { getAuthenticatedUser, type AuthenticatedUser } from "./auth";

export function stripApiBasePath(path: string): string {
  return path.replace(/^\/api(?:\/v\d+)?(?=\/|$)/, "") || "/";
}

export function normalizeRbacMethod(method: string): string {
  const upper = method.toUpperCase();
  return upper === "HEAD" ? "GET" : upper;
}

export function resolveMatchedApiPath(c: Context): string | null {
  const method = normalizeRbacMethod(c.req.method);
  const routes = matchedRoutes(c);
  for (let index = routes.length - 1; index >= 0; index -= 1) {
    const candidate = routes[index];
    const candidateMethod = candidate.method.toUpperCase();
    if (
      !candidate.path.includes("*") &&
      (candidateMethod === method || candidateMethod === "ALL")
    ) {
      return stripApiBasePath(candidate.path);
    }
  }
  return null;
}

export function hasMatchedNonWildcardRoute(c: Context): boolean {
  return matchedRoutes(c).some((candidate) => !candidate.path.includes("*"));
}

export function isSystemAdmin(user: AuthenticatedUser): boolean {
  return user.roleCode === SYSTEM_ADMIN_ROLE_CODE;
}

export function assertSystemAdmin(user: AuthenticatedUser): void {
  if (!isSystemAdmin(user)) {
    throw new ForbiddenException("Administrator privileges required");
  }
}

export async function hasButtonPermission(
  userId: number,
  permission: string,
): Promise<boolean> {
  const db = await getDb();
  const [row] = await db
    .select({ id: sysPages.id })
    .from(sysUsers)
    .innerJoin(sysRoles, eq(sysUsers.roleId, sysRoles.id))
    .innerJoin(sysRolePages, eq(sysRoles.id, sysRolePages.roleId))
    .innerJoin(sysPages, eq(sysRolePages.pageId, sysPages.id))
    .where(
      and(
        eq(sysUsers.id, userId),
        eq(sysRoles.status, 1),
        eq(sysPages.auths, permission),
        eq(sysPages.menuType, 1),
        eq(sysPages.status, 1),
      ),
    )
    .limit(1);

  return Boolean(row);
}

export async function hasApiPermission(
  userId: number,
  method: string,
  path: string,
): Promise<boolean> {
  const db = await getDb();
  const [row] = await db
    .select({ id: sysApiPermissions.id })
    .from(sysUsers)
    .innerJoin(sysRoles, eq(sysUsers.roleId, sysRoles.id))
    .innerJoin(
      sysRoleApiPermissions,
      eq(sysRoles.id, sysRoleApiPermissions.roleId),
    )
    .innerJoin(
      sysApiPermissions,
      eq(sysRoleApiPermissions.apiPermissionId, sysApiPermissions.id),
    )
    .where(
      and(
        eq(sysUsers.id, userId),
        eq(sysRoles.status, 1),
        eq(sysApiPermissions.method, method),
        eq(sysApiPermissions.path, path),
        eq(sysApiPermissions.status, 1),
      ),
    )
    .limit(1);

  return Boolean(row);
}

export async function assertButtonPermission(
  user: AuthenticatedUser,
  permission: string,
): Promise<void> {
  if (
    !isSystemAdmin(user) &&
    !(await hasButtonPermission(user.userId, permission))
  ) {
    throw new ForbiddenException(`Missing button permission: ${permission}`);
  }
}

export async function assertApiPermission(
  user: AuthenticatedUser,
  method: string,
  path: string,
): Promise<void> {
  if (
    !isSystemAdmin(user) &&
    !(await hasApiPermission(user.userId, method, path))
  ) {
    throw new ForbiddenException(`Missing API permission: ${method} ${path}`);
  }
}

export function requireApiPermission(
  checkPermission: (
    user: AuthenticatedUser,
    method: string,
    path: string,
  ) => Promise<void> = assertApiPermission,
) {
  return async (c: Context, next: Next) => {
    const user = getAuthenticatedUser(c);
    const method = normalizeRbacMethod(c.req.method);
    const matchedPath = resolveMatchedApiPath(c);
    if (!matchedPath) {
      if (hasMatchedNonWildcardRoute(c)) {
        const requestPath = stripApiBasePath(new URL(c.req.url).pathname);
        throw new ForbiddenException(
          `Missing API permission: ${method} ${requestPath}`,
        );
      }
      await next();
      return;
    }
    await checkPermission(user, method, matchedPath);
    await next();
  };
}
