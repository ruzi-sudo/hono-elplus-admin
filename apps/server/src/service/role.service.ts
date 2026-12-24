import {
  eq,
  like,
  and,
  count,
  asc,
  desc,
  inArray,
  type SQL,
} from "drizzle-orm";
import type { MySql2Database } from "drizzle-orm/mysql2";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  isDuplicateKeyError,
  NotFoundException,
} from "../common/exception";
import { buildPagination, toIsoTimestamp } from "../common/schemas";
import { getDb } from "../db";
import {
  sysRoles,
  sysRolePages,
  sysUsers,
  sysPages,
  sysApiPermissions,
  sysRoleApiPermissions,
} from "../db/schema";
import type * as schema from "../db/schema";
import type { AuthenticatedUser } from "../middlewares/auth";
import { isSystemAdmin } from "../middlewares/rbac";
import { parseSort } from "./list-sort";
import { isReachableHomePage } from "./home-page";
import {
  clearRevokedOnlineCredentials,
  revokeUserSessionsTx,
  type RevokedOnlineSession,
} from "./session-revocation";

const PROTECTED_ROLE_CODES = new Set(["admin", "common"]);

function isProtectedRoleCode(code: string): boolean {
  return PROTECTED_ROLE_CODES.has(code.trim().toLowerCase());
}

export interface RoleDto {
  id: number;
  name: string;
  code: string;
  status: number;
  remark: string;
  createdAt: string;
  updatedAt: string;
}

function mapRole(row: {
  id: number;
  name: string;
  code: string;
  status: number | null;
  remark: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}): RoleDto {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    status: row.status ?? 1,
    remark: row.remark || "",
    createdAt: toIsoTimestamp(row.createdAt),
    updatedAt: toIsoTimestamp(row.updatedAt),
  };
}

function assertMutableRole(code: string): void {
  if (isProtectedRoleCode(code)) {
    throw new ForbiddenException(
      "Built-in system roles cannot be modified or deleted",
    );
  }
}

type PermissionQueries = Pick<MySql2Database<typeof schema>, "select">;

function resolveGrantChanges(
  existingIds: number[],
  requestedIds: number[],
  editableIds: ReadonlySet<number> | undefined,
  forbiddenMessage: string,
) {
  const existing = new Set(existingIds);
  const requested = new Set(requestedIds);
  const added = [...requested].filter((id) => !existing.has(id));
  if (editableIds && added.some((id) => !editableIds.has(id))) {
    throw new ForbiddenException(forbiddenMessage);
  }

  // Omitting an out-of-scope grant must not revoke it; submitting it is a no-op.
  const removed = existingIds.filter(
    (id) => !requested.has(id) && (!editableIds || editableIds.has(id)),
  );
  return { added, removed };
}

async function getUserApiPermissionIds(
  db: PermissionQueries,
  userId: number,
): Promise<Set<number>> {
  const rows = await db
    .select({ apiPermissionId: sysRoleApiPermissions.apiPermissionId })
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
        eq(sysApiPermissions.status, 1),
      ),
    );
  return new Set(rows.map((row) => row.apiPermissionId));
}

async function assertValidHomePage(
  db: PermissionQueries,
  menuIds: number[],
  homePageId: number | null,
): Promise<void> {
  if (homePageId === null) return;
  if (!menuIds.includes(homePageId)) {
    throw new BadRequestException(
      "Role home page must be included in granted menus",
    );
  }

  const allPages = await db
    .select({
      id: sysPages.id,
      parentId: sysPages.parentId,
      menuType: sysPages.menuType,
      path: sysPages.path,
      component: sysPages.component,
      status: sysPages.status,
      showLink: sysPages.showLink,
    })
    .from(sysPages);

  if (!isReachableHomePage(homePageId, allPages)) {
    throw new BadRequestException(
      "Role home page must be an active, visible, and reachable page",
    );
  }
}

async function getUserPageIds(
  db: PermissionQueries,
  userId: number,
): Promise<Set<number>> {
  const rows = await db
    .select({ pageId: sysRolePages.pageId })
    .from(sysUsers)
    .innerJoin(sysRoles, eq(sysUsers.roleId, sysRoles.id))
    .innerJoin(sysRolePages, eq(sysRoles.id, sysRolePages.roleId))
    .innerJoin(sysPages, eq(sysRolePages.pageId, sysPages.id))
    .where(
      and(
        eq(sysUsers.id, userId),
        eq(sysRoles.status, 1),
        eq(sysPages.status, 1),
      ),
    );
  return new Set(rows.map((row) => row.pageId));
}

export async function assertRoleAssignableTx(
  db: PermissionQueries,
  user: AuthenticatedUser,
  roleId: number | null,
  existingRoleId?: number | null,
): Promise<void> {
  if (roleId === null) return;

  const [role] = await db
    .select({ id: sysRoles.id, code: sysRoles.code })
    .from(sysRoles)
    .where(eq(sysRoles.id, roleId))
    .limit(1);
  if (!role) {
    throw new BadRequestException("Specified role does not exist");
  }
  if (isSystemAdmin(user)) return;
  if (existingRoleId !== undefined && roleId === existingRoleId) return;

  if (isProtectedRoleCode(role.code)) {
    throw new ForbiddenException("Cannot assign built-in system roles");
  }
  if (user.roleCode === role.code) {
    throw new ForbiddenException(
      "Cannot assign a role assigned to your own account",
    );
  }

  await assertRoleGrantsAssignable(db, user.userId, role.id);
}

export async function assertRoleAssignable(
  user: AuthenticatedUser,
  roleId: number | null,
  existingRoleId?: number | null,
): Promise<void> {
  const db = await getDb();
  await assertRoleAssignableTx(db, user, roleId, existingRoleId);
}

export function isRoleGrantsStrictlyLower(
  targetPageIds: readonly number[],
  targetApiPermissionIds: readonly number[],
  actorPageIds: ReadonlySet<number>,
  actorApiPermissionIds: ReadonlySet<number>,
): boolean {
  if (targetPageIds.some((pageId) => !actorPageIds.has(pageId))) {
    return false;
  }
  if (
    targetApiPermissionIds.some(
      (apiPermissionId) => !actorApiPermissionIds.has(apiPermissionId),
    )
  ) {
    return false;
  }
  const targetPageSet = new Set(targetPageIds);
  const targetApiSet = new Set(targetApiPermissionIds);
  const actorHasStrictlyMorePages = [...actorPageIds].some(
    (pageId) => !targetPageSet.has(pageId),
  );
  const actorHasStrictlyMoreApis = [...actorApiPermissionIds].some(
    (apiId) => !targetApiSet.has(apiId),
  );
  return actorHasStrictlyMorePages || actorHasStrictlyMoreApis;
}

async function assertRoleGrantsAssignable(
  db: PermissionQueries,
  userId: number,
  roleId: number,
): Promise<{
  targetPageIds: number[];
  targetApiPermissionIds: number[];
  allowedPageIds: Set<number>;
  allowedApiPermissionIds: Set<number>;
}> {
  const [
    targetPageRows,
    allowedPageIds,
    targetApiPermissionRows,
    allowedApiPermissionIds,
  ] = await Promise.all([
    db
      .select({ pageId: sysRolePages.pageId })
      .from(sysRolePages)
      .where(eq(sysRolePages.roleId, roleId)),
    getUserPageIds(db, userId),
    db
      .select({ apiPermissionId: sysRoleApiPermissions.apiPermissionId })
      .from(sysRoleApiPermissions)
      .where(eq(sysRoleApiPermissions.roleId, roleId)),
    getUserApiPermissionIds(db, userId),
  ]);

  const targetPageIds = targetPageRows.map((row) => row.pageId);
  const targetApiPermissionIds = targetApiPermissionRows.map(
    (row) => row.apiPermissionId,
  );

  if (targetPageIds.some((pageId) => !allowedPageIds.has(pageId))) {
    throw new ForbiddenException(
      "Cannot manage or assign a role with broader menu permissions",
    );
  }

  if (
    targetApiPermissionIds.some(
      (apiPermissionId) => !allowedApiPermissionIds.has(apiPermissionId),
    )
  ) {
    throw new ForbiddenException(
      "Cannot manage or assign a role with broader API permissions",
    );
  }

  if (
    !isRoleGrantsStrictlyLower(
      targetPageIds,
      targetApiPermissionIds,
      allowedPageIds,
      allowedApiPermissionIds,
    )
  ) {
    throw new ForbiddenException(
      "Cannot manage or assign a role with equal or broader permissions",
    );
  }

  return {
    targetPageIds,
    targetApiPermissionIds,
    allowedPageIds,
    allowedApiPermissionIds,
  };
}

export function filterAssignableRoleOptions(
  roles: ReadonlyArray<{ id: number; name: string; code: string }>,
  actorPageIds: ReadonlySet<number>,
  actorApiPermissionIds: ReadonlySet<number>,
  rolePageIdsByRole: ReadonlyMap<number, ReadonlyArray<number>>,
  roleApiPermissionIdsByRole: ReadonlyMap<number, ReadonlyArray<number>>,
  actorRoleCode?: string | null,
): Array<{ id: number; name: string }> {
  return roles
    .filter((role) => {
      if (isProtectedRoleCode(role.code)) return false;
      if (actorRoleCode && role.code === actorRoleCode) return false;
      const rolePages = rolePageIdsByRole.get(role.id) ?? [];
      const roleApis = roleApiPermissionIdsByRole.get(role.id) ?? [];
      return isRoleGrantsStrictlyLower(
        rolePages,
        roleApis,
        actorPageIds,
        actorApiPermissionIds,
      );
    })
    .map(({ id, name }) => ({ id, name }));
}

export async function listAllRoles(user?: AuthenticatedUser) {
  const db = await getDb();
  const roles = await db
    .select({ id: sysRoles.id, name: sysRoles.name, code: sysRoles.code })
    .from(sysRoles)
    .orderBy(desc(sysRoles.id));

  if (!user || isSystemAdmin(user)) {
    return roles.map(({ id, name }) => ({ id, name }));
  }

  const candidateRoles = roles.filter(
    (role) => !isProtectedRoleCode(role.code) && role.code !== user.roleCode,
  );
  const candidateIds = candidateRoles.map((role) => role.id);
  if (candidateIds.length === 0) return [];

  const [
    actorPageIds,
    actorApiPermissionIds,
    rolePageRows,
    roleApiPermissionRows,
  ] = await Promise.all([
    getUserPageIds(db, user.userId),
    getUserApiPermissionIds(db, user.userId),
    db
      .select({ roleId: sysRolePages.roleId, pageId: sysRolePages.pageId })
      .from(sysRolePages)
      .where(inArray(sysRolePages.roleId, candidateIds)),
    db
      .select({
        roleId: sysRoleApiPermissions.roleId,
        apiPermissionId: sysRoleApiPermissions.apiPermissionId,
      })
      .from(sysRoleApiPermissions)
      .where(inArray(sysRoleApiPermissions.roleId, candidateIds)),
  ]);

  const rolePageMap = new Map<number, number[]>();
  for (const row of rolePageRows) {
    const list = rolePageMap.get(row.roleId) ?? [];
    list.push(row.pageId);
    rolePageMap.set(row.roleId, list);
  }

  const roleApiMap = new Map<number, number[]>();
  for (const row of roleApiPermissionRows) {
    const list = roleApiMap.get(row.roleId) ?? [];
    list.push(row.apiPermissionId);
    roleApiMap.set(row.roleId, list);
  }

  return filterAssignableRoleOptions(
    candidateRoles,
    actorPageIds,
    actorApiPermissionIds,
    rolePageMap,
    roleApiMap,
    user.roleCode,
  );
}

export async function listApiPermissionRoles(user?: AuthenticatedUser) {
  const db = await getDb();
  const roles = await db
    .select({
      id: sysRoles.id,
      name: sysRoles.name,
      code: sysRoles.code,
      status: sysRoles.status,
    })
    .from(sysRoles)
    .orderBy(desc(sysRoles.id));
  const mapped = roles.map((role) => ({ ...role, status: role.status ?? 0 }));
  if (!user || isSystemAdmin(user)) {
    return mapped;
  }

  const candidateRoles = mapped.filter(
    (role) => !isProtectedRoleCode(role.code) && role.code !== user.roleCode,
  );
  const candidateIds = candidateRoles.map((role) => role.id);
  if (candidateIds.length === 0) return [];

  const [
    actorPageIds,
    actorApiPermissionIds,
    rolePageRows,
    roleApiPermissionRows,
  ] = await Promise.all([
    getUserPageIds(db, user.userId),
    getUserApiPermissionIds(db, user.userId),
    db
      .select({ roleId: sysRolePages.roleId, pageId: sysRolePages.pageId })
      .from(sysRolePages)
      .where(inArray(sysRolePages.roleId, candidateIds)),
    db
      .select({
        roleId: sysRoleApiPermissions.roleId,
        apiPermissionId: sysRoleApiPermissions.apiPermissionId,
      })
      .from(sysRoleApiPermissions)
      .where(inArray(sysRoleApiPermissions.roleId, candidateIds)),
  ]);

  const rolePageMap = new Map<number, number[]>();
  for (const row of rolePageRows) {
    const list = rolePageMap.get(row.roleId) ?? [];
    list.push(row.pageId);
    rolePageMap.set(row.roleId, list);
  }

  const roleApiMap = new Map<number, number[]>();
  for (const row of roleApiPermissionRows) {
    const list = roleApiMap.get(row.roleId) ?? [];
    list.push(row.apiPermissionId);
    roleApiMap.set(row.roleId, list);
  }

  const assignableIds = new Set(
    filterAssignableRoleOptions(
      candidateRoles,
      actorPageIds,
      actorApiPermissionIds,
      rolePageMap,
      roleApiMap,
      user.roleCode,
    ).map((role) => role.id),
  );
  return candidateRoles.filter((role) => assignableIds.has(role.id));
}

export async function getApiPermissionById(id: number) {
  const db = await getDb();
  const [permission] = await db
    .select({
      id: sysApiPermissions.id,
      code: sysApiPermissions.code,
      name: sysApiPermissions.name,
      module: sysApiPermissions.module,
      method: sysApiPermissions.method,
      path: sysApiPermissions.path,
      description: sysApiPermissions.description,
      sort: sysApiPermissions.sort,
      status: sysApiPermissions.status,
    })
    .from(sysApiPermissions)
    .where(eq(sysApiPermissions.id, id))
    .limit(1);

  if (!permission) {
    throw new NotFoundException("API permission not found");
  }
  return permission;
}

export async function listApiPermissions(user: AuthenticatedUser) {
  const db = await getDb();
  const permissions = await db
    .select({
      id: sysApiPermissions.id,
      code: sysApiPermissions.code,
      name: sysApiPermissions.name,
      module: sysApiPermissions.module,
      method: sysApiPermissions.method,
      path: sysApiPermissions.path,
      description: sysApiPermissions.description,
      sort: sysApiPermissions.sort,
      status: sysApiPermissions.status,
    })
    .from(sysApiPermissions)
    .orderBy(
      sysApiPermissions.module,
      sysApiPermissions.sort,
      sysApiPermissions.id,
    );
  const editableIds = isSystemAdmin(user)
    ? undefined
    : await getUserApiPermissionIds(db, user.userId);
  return permissions.map((permission) => ({
    ...permission,
    assignable: !editableIds || editableIds.has(permission.id),
  }));
}

export async function createApiPermission(input: {
  code: string;
  name: string;
  module: string;
  method: string;
  path: string;
  description?: string;
  sort?: number;
  status?: number;
}) {
  const db = await getDb();
  try {
    const [result] = await db.insert(sysApiPermissions).values(input);
    return { id: Number(result.insertId) };
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new ConflictException(
        "API permission code or method/path already exists",
      );
    }
    throw err;
  }
}

export async function updateApiPermission(input: {
  id: number;
  code?: string;
  name?: string;
  module?: string;
  method?: string;
  path?: string;
  description?: string;
  sort?: number;
  status?: number;
}) {
  const db = await getDb();
  const { id, ...changes } = input;
  try {
    await db.transaction(async (tx) => {
      const [current] = await tx
        .select({
          method: sysApiPermissions.method,
          path: sysApiPermissions.path,
        })
        .from(sysApiPermissions)
        .where(eq(sysApiPermissions.id, id))
        .for("update");
      if (!current) {
        throw new NotFoundException("API permission not found");
      }

      const repointsEndpoint =
        (changes.method !== undefined && changes.method !== current.method) ||
        (changes.path !== undefined && changes.path !== current.path);
      if (repointsEndpoint) {
        const [grant] = await tx
          .select({ id: sysRoleApiPermissions.id })
          .from(sysRoleApiPermissions)
          .where(eq(sysRoleApiPermissions.apiPermissionId, id))
          .limit(1);
        if (grant) {
          throw new ConflictException(
            "Cannot change method or path for an assigned API permission",
          );
        }
      }

      await tx
        .update(sysApiPermissions)
        .set({ ...changes, updatedAt: new Date() })
        .where(eq(sysApiPermissions.id, id));
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new ConflictException(
        "API permission code or method/path already exists",
      );
    }
    throw err;
  }

  const [updated] = await db
    .select({
      id: sysApiPermissions.id,
      code: sysApiPermissions.code,
      name: sysApiPermissions.name,
      module: sysApiPermissions.module,
      method: sysApiPermissions.method,
      path: sysApiPermissions.path,
      description: sysApiPermissions.description,
      sort: sysApiPermissions.sort,
      status: sysApiPermissions.status,
    })
    .from(sysApiPermissions)
    .where(eq(sysApiPermissions.id, id))
    .limit(1);

  if (!updated) {
    throw new NotFoundException("API permission not found");
  }
  return updated;
}

export async function getRoleMenuIds(
  roleId: number,
  user?: AuthenticatedUser,
) {
  const db = await getDb();
  const [role] = await db
    .select({ code: sysRoles.code, homePageId: sysRoles.homePageId })
    .from(sysRoles)
    .where(eq(sysRoles.id, roleId))
    .limit(1);
  if (!role) {
    throw new NotFoundException("Role not found");
  }

  if (user && !isSystemAdmin(user)) {
    if (isProtectedRoleCode(role.code)) {
      throw new ForbiddenException(
        "Cannot inspect built-in system role permissions",
      );
    }
    if (user.roleCode === role.code) {
      throw new ForbiddenException(
        "Cannot inspect a role assigned to your own account",
      );
    }
    await assertRoleGrantsAssignable(db, user.userId, roleId);
  }

  const rows = await db
    .select({ pageId: sysRolePages.pageId })
    .from(sysRolePages)
    .where(eq(sysRolePages.roleId, roleId));

  return {
    menuIds: rows.map((row) => row.pageId),
    homePageId: role.homePageId ?? null,
  };
}

export async function getRoleApiPermissionIds(
  roleId: number,
  user?: AuthenticatedUser,
) {
  const db = await getDb();
  const [role] = await db
    .select({ id: sysRoles.id, code: sysRoles.code })
    .from(sysRoles)
    .where(eq(sysRoles.id, roleId))
    .limit(1);
  if (!role) {
    throw new NotFoundException("Role not found");
  }

  if (user && !isSystemAdmin(user)) {
    if (isProtectedRoleCode(role.code)) {
      throw new ForbiddenException(
        "Cannot inspect built-in system role permissions",
      );
    }
    if (user.roleCode === role.code) {
      throw new ForbiddenException(
        "Cannot inspect a role assigned to your own account",
      );
    }
    await assertRoleGrantsAssignable(db, user.userId, roleId);
  }

  const rows = await db
    .select({ apiPermissionId: sysRoleApiPermissions.apiPermissionId })
    .from(sysRoleApiPermissions)
    .where(eq(sysRoleApiPermissions.roleId, roleId));

  return { apiPermissionIds: rows.map((row) => row.apiPermissionId) };
}

export async function getRoleById(
  id: number,
  user?: AuthenticatedUser,
): Promise<RoleDto> {
  const db = await getDb();
  const [row] = await db
    .select({
      id: sysRoles.id,
      name: sysRoles.name,
      code: sysRoles.code,
      status: sysRoles.status,
      remark: sysRoles.remark,
      createdAt: sysRoles.createdAt,
      updatedAt: sysRoles.updatedAt,
    })
    .from(sysRoles)
    .where(eq(sysRoles.id, id))
    .limit(1);

  if (!row) {
    throw new NotFoundException("Role not found");
  }

  if (user && !isSystemAdmin(user)) {
    if (isProtectedRoleCode(row.code)) {
      throw new ForbiddenException("Cannot inspect built-in system roles");
    }
    if (user.roleCode === row.code) {
      throw new ForbiddenException(
        "Cannot inspect a role assigned to your own account",
      );
    }
    await assertRoleGrantsAssignable(db, user.userId, id);
  }

  return mapRole(row);
}

export async function listRoles(
  params: {
    name?: string;
    status?: number;
    code?: string;
    page: number;
    limit: number;
    sort?: string;
  },
  user?: AuthenticatedUser,
) {
  const db = await getDb();
  const { page, limit } = params;

  const conditions: SQL[] = [];
  if (user && !isSystemAdmin(user)) {
    const manageableRoles = await listApiPermissionRoles(user);
    const manageableRoleIds = manageableRoles.map((role) => role.id);
    if (manageableRoleIds.length === 0) {
      return {
        items: [],
        pagination: buildPagination(page, limit, 0),
      };
    }
    conditions.push(inArray(sysRoles.id, manageableRoleIds));
  }
  if (params.name) conditions.push(like(sysRoles.name, `%${params.name}%`));
  if (params.status !== undefined && params.status !== null) {
    conditions.push(eq(sysRoles.status, params.status));
  }
  if (params.code) {
    const codes = params.code
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (codes.length > 0) {
      conditions.push(inArray(sysRoles.code, codes));
    }
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ count: total }] = await db
    .select({ count: count() })
    .from(sysRoles)
    .where(whereClause);

  const offset = (page - 1) * limit;
  const sort = parseSort(params.sort, ["createdAt"], "id");
  const roles = await db
    .select({
      id: sysRoles.id,
      name: sysRoles.name,
      code: sysRoles.code,
      status: sysRoles.status,
      remark: sysRoles.remark,
      createdAt: sysRoles.createdAt,
      updatedAt: sysRoles.updatedAt,
    })
    .from(sysRoles)
    .where(whereClause)
    .orderBy(
      sort.field === "id"
        ? desc(sysRoles.id)
        : sort.direction === "asc"
          ? asc(sysRoles.createdAt)
          : desc(sysRoles.createdAt),
      ...(sort.field === "id"
        ? []
        : [sort.direction === "asc" ? asc(sysRoles.id) : desc(sysRoles.id)]),
    )
    .limit(limit)
    .offset(offset);

  return {
    items: roles.map(mapRole),
    pagination: buildPagination(page, limit, total),
  };
}

export async function createRole(params: {
  name: string;
  code: string;
  status?: number;
  remark?: string;
}) {
  const db = await getDb();

  if (isProtectedRoleCode(params.code)) {
    throw new BadRequestException("Role code is reserved by the system");
  }

  const [existing] = await db
    .select({ id: sysRoles.id, code: sysRoles.code })
    .from(sysRoles)
    .where(eq(sysRoles.code, params.code))
    .limit(1);
  if (existing) {
    throw new ConflictException("Role code already exists");
  }

  const [result] = await db.insert(sysRoles).values({
    name: params.name,
    code: params.code,
    status: params.status ?? 1,
    remark: params.remark || null,
  } as typeof sysRoles.$inferInsert);

  return { id: Number(result.insertId) };
}

export async function updateRole(
  params: {
    id: number;
    name?: string;
    code?: string;
    status?: number;
    remark?: string;
  },
  user: AuthenticatedUser,
): Promise<RoleDto> {
  const db = await getDb();
  const { id, ...changes } = params;
  const revokedOnlineSessions = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ code: sysRoles.code, status: sysRoles.status })
      .from(sysRoles)
      .where(eq(sysRoles.id, id))
      .for("update");
    if (!existing) {
      throw new NotFoundException("Role not found");
    }
    assertMutableRole(existing.code);

    if (changes.code !== undefined && changes.code !== existing.code) {
      if (isProtectedRoleCode(changes.code)) {
        throw new BadRequestException("Role code is reserved by the system");
      }
      const [sameCode] = await tx
        .select({ id: sysRoles.id })
        .from(sysRoles)
        .where(eq(sysRoles.code, changes.code))
        .limit(1);
      if (sameCode && sameCode.id !== id) {
        throw new ConflictException("Role code already exists");
      }
    }

    if (!isSystemAdmin(user)) {
      if (user.roleCode === existing.code) {
        throw new ForbiddenException(
          "Cannot modify a role assigned to your own account",
        );
      }
      await assertRoleGrantsAssignable(tx, user.userId, id);
    }

    if (Object.values(changes).some((value) => value !== undefined)) {
      await tx
        .update(sysRoles)
        .set({ ...changes, updatedAt: new Date() })
        .where(eq(sysRoles.id, id));
    }

    if (existing.status !== 0 && changes.status === 0) {
      const affectedUsers = await tx
        .select({ id: sysUsers.id })
        .from(sysUsers)
        .where(eq(sysUsers.roleId, id));
      return revokeUserSessionsTx(
        tx,
        affectedUsers.map((row) => row.id),
      );
    }

    return [] as RevokedOnlineSession[];
  });

  await clearRevokedOnlineCredentials(revokedOnlineSessions);
  return getRoleById(id);
}

export async function deleteRole(id: number, user: AuthenticatedUser) {
  const db = await getDb();

  const revokedOnlineSessions = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: sysRoles.id, code: sysRoles.code })
      .from(sysRoles)
      .where(eq(sysRoles.id, id))
      .for("update");
    if (!existing) {
      throw new NotFoundException("Role not found");
    }

    assertMutableRole(existing.code);

    if (!isSystemAdmin(user)) {
      if (user.roleCode === existing.code) {
        throw new ForbiddenException(
          "Cannot delete a role assigned to your own account",
        );
      }
      await assertRoleGrantsAssignable(tx, user.userId, id);
    }

    const affectedUsers = await tx
      .select({ id: sysUsers.id })
      .from(sysUsers)
      .where(eq(sysUsers.roleId, id));

    if (!isSystemAdmin(user) && affectedUsers.length > 0) {
      throw new ForbiddenException(
        "Cannot delete a role that would reassign users to a built-in role",
      );
    }

    await tx.delete(sysRolePages).where(eq(sysRolePages.roleId, id));
    await tx
      .delete(sysRoleApiPermissions)
      .where(eq(sysRoleApiPermissions.roleId, id));

    let sessions: RevokedOnlineSession[] = [];
    if (affectedUsers.length > 0) {
      const [commonRole] = await tx
        .select({ id: sysRoles.id })
        .from(sysRoles)
        .where(eq(sysRoles.code, "common"))
        .limit(1);
      await tx
        .update(sysUsers)
        .set({ roleId: commonRole?.id ?? null, updatedAt: new Date() })
        .where(eq(sysUsers.roleId, id));
      sessions = await revokeUserSessionsTx(
        tx,
        affectedUsers.map((row) => row.id),
      );
    }

    await tx.delete(sysRoles).where(eq(sysRoles.id, id));
    return sessions;
  });

  await clearRevokedOnlineCredentials(revokedOnlineSessions);
}

export async function saveRoleMenu(
  id: number,
  menuIds: number[],
  homePageId: number | null,
  user: AuthenticatedUser,
) {
  const db = await getDb();
  const revokedOnlineSessions = await db.transaction(async (tx) => {
    const [role] = await tx
      .select({ code: sysRoles.code, homePageId: sysRoles.homePageId })
      .from(sysRoles)
      .where(eq(sysRoles.id, id))
      .for("update");
    if (!role) {
      throw new NotFoundException("Role not found");
    }
    assertMutableRole(role.code);

    let actorScope: Awaited<
      ReturnType<typeof assertRoleGrantsAssignable>
    > | null = null;
    if (!isSystemAdmin(user)) {
      if (user.roleCode === role.code) {
        throw new ForbiddenException(
          "Cannot modify permissions of a role assigned to your own account",
        );
      }
      actorScope = await assertRoleGrantsAssignable(tx, user.userId, id);
    }

    const existingIds = actorScope
      ? actorScope.targetPageIds
      : (
          await tx
            .select({ pageId: sysRolePages.pageId })
            .from(sysRolePages)
            .where(eq(sysRolePages.roleId, id))
        ).map((row) => row.pageId);
    const editableIds = actorScope ? actorScope.allowedPageIds : undefined;
    const { added, removed } = resolveGrantChanges(
      existingIds,
      menuIds,
      editableIds,
      "Cannot grant menu permissions outside your own scope",
    );

    if (added.length > 0) {
      const pages = await tx
        .select({ id: sysPages.id })
        .from(sysPages)
        .where(inArray(sysPages.id, added));
      if (pages.length !== added.length) {
        throw new BadRequestException("Menu grants contain non-existent page IDs");
      }
    }

    const finalIds = new Set(existingIds);
    for (const pageId of removed) finalIds.delete(pageId);
    for (const pageId of added) finalIds.add(pageId);

    if (
      actorScope &&
      !isRoleGrantsStrictlyLower(
        [...finalIds],
        actorScope.targetApiPermissionIds,
        actorScope.allowedPageIds,
        actorScope.allowedApiPermissionIds,
      )
    ) {
      throw new ForbiddenException(
        "Cannot grant a role permissions equal to or broader than your own",
      );
    }

    if (homePageId === null) {
      if (
        editableIds &&
        role.homePageId !== null &&
        !editableIds.has(role.homePageId)
      ) {
        throw new ForbiddenException(
          "Cannot clear a role home page outside your own scope",
        );
      }
    } else {
      if (editableIds && !editableIds.has(homePageId)) {
        if (homePageId !== role.homePageId) {
          throw new ForbiddenException(
            "Cannot set a role home page outside your own scope",
          );
        }
      } else {
        await assertValidHomePage(tx, [...finalIds], homePageId);
      }
    }

    if (removed.length > 0) {
      await tx.delete(sysRolePages).where(
        and(eq(sysRolePages.roleId, id), inArray(sysRolePages.pageId, removed)),
      );
    }
    if (added.length > 0) {
      await tx
        .insert(sysRolePages)
        .values(added.map((pageId) => ({ roleId: id, pageId })));
    }
    await tx
      .update(sysRoles)
      .set({ homePageId, updatedAt: new Date() })
      .where(eq(sysRoles.id, id));

    if (removed.length > 0) {
      const affectedUsers = await tx
        .select({ id: sysUsers.id })
        .from(sysUsers)
        .where(eq(sysUsers.roleId, id));
      return revokeUserSessionsTx(
        tx,
        affectedUsers.map((row) => row.id),
      );
    }

    return [] as RevokedOnlineSession[];
  });

  await clearRevokedOnlineCredentials(revokedOnlineSessions);
}

export async function saveRoleApiPermissions(
  id: number,
  apiPermissionIds: number[],
  user: AuthenticatedUser,
) {
  const db = await getDb();
  const revokedOnlineSessions = await db.transaction(async (tx) => {
    const [role] = await tx
      .select({ code: sysRoles.code })
      .from(sysRoles)
      .where(eq(sysRoles.id, id))
      .for("update");
    if (!role) {
      throw new NotFoundException("Role not found");
    }
    if (role.code === "admin") {
      throw new ForbiddenException(
        "Built-in administrator role always holds all API permissions",
      );
    }
    if (isProtectedRoleCode(role.code) && !isSystemAdmin(user)) {
      throw new ForbiddenException(
        "Only administrators can update built-in role API permissions",
      );
    }
    let actorScope: Awaited<
      ReturnType<typeof assertRoleGrantsAssignable>
    > | null = null;
    if (!isSystemAdmin(user)) {
      if (user.roleCode === role.code) {
        throw new ForbiddenException(
          "Cannot modify permissions of a role assigned to your own account",
        );
      }
      actorScope = await assertRoleGrantsAssignable(tx, user.userId, id);
    }

    const requestedIds = [...new Set(apiPermissionIds)];
    const definitions =
      requestedIds.length > 0
        ? await tx
            .select({ id: sysApiPermissions.id })
            .from(sysApiPermissions)
            .where(inArray(sysApiPermissions.id, requestedIds))
            .for("share")
        : [];
    const existingApiIds = actorScope
      ? actorScope.targetApiPermissionIds
      : (
          await tx
            .select({ apiPermissionId: sysRoleApiPermissions.apiPermissionId })
            .from(sysRoleApiPermissions)
            .where(eq(sysRoleApiPermissions.roleId, id))
        ).map((row) => row.apiPermissionId);
    const editableIds = actorScope
      ? actorScope.allowedApiPermissionIds
      : undefined;
    const { added, removed } = resolveGrantChanges(
      existingApiIds,
      requestedIds,
      editableIds,
      "Cannot grant API permissions outside your own scope",
    );
    if (definitions.length !== requestedIds.length) {
      throw new BadRequestException(
        "API permissions contain non-existent permission IDs",
      );
    }

    const finalApiIds = new Set(existingApiIds);
    for (const apiId of removed) finalApiIds.delete(apiId);
    for (const apiId of added) finalApiIds.add(apiId);

    if (
      actorScope &&
      !isRoleGrantsStrictlyLower(
        actorScope.targetPageIds,
        [...finalApiIds],
        actorScope.allowedPageIds,
        actorScope.allowedApiPermissionIds,
      )
    ) {
      throw new ForbiddenException(
        "Cannot grant a role permissions equal to or broader than your own",
      );
    }

    if (removed.length > 0) {
      await tx.delete(sysRoleApiPermissions).where(
        and(
          eq(sysRoleApiPermissions.roleId, id),
          inArray(sysRoleApiPermissions.apiPermissionId, removed),
        ),
      );
    }
    if (added.length > 0) {
      await tx.insert(sysRoleApiPermissions).values(
        added.map((apiPermissionId) => ({ roleId: id, apiPermissionId })),
      );
    }

    if (removed.length > 0) {
      const affectedUsers = await tx
        .select({ id: sysUsers.id })
        .from(sysUsers)
        .where(eq(sysUsers.roleId, id));
      return revokeUserSessionsTx(
        tx,
        affectedUsers.map((row) => row.id),
      );
    }

    return [] as RevokedOnlineSession[];
  });

  await clearRevokedOnlineCredentials(revokedOnlineSessions);
}
