import {
  eq,
  like,
  and,
  count,
  asc,
  desc,
  inArray,
  ne,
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
  sysUserRoles,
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

const PROTECTED_ROLE_CODES = new Set(["admin", "common"]);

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
  if (PROTECTED_ROLE_CODES.has(code)) {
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
    .from(sysRoleApiPermissions)
    .innerJoin(
      sysUserRoles,
      eq(sysRoleApiPermissions.roleId, sysUserRoles.roleId),
    )
    .innerJoin(sysRoles, eq(sysRoleApiPermissions.roleId, sysRoles.id))
    .innerJoin(
      sysApiPermissions,
      eq(sysRoleApiPermissions.apiPermissionId, sysApiPermissions.id),
    )
    .where(
      and(
        eq(sysUserRoles.userId, userId),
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
    .from(sysRolePages)
    .innerJoin(sysUserRoles, eq(sysRolePages.roleId, sysUserRoles.roleId))
    .innerJoin(sysRoles, eq(sysRolePages.roleId, sysRoles.id))
    .innerJoin(sysPages, eq(sysRolePages.pageId, sysPages.id))
    .where(
      and(
        eq(sysUserRoles.userId, userId),
        eq(sysRoles.status, 1),
        eq(sysPages.status, 1),
      ),
    );
  return new Set(rows.map((row) => row.pageId));
}

export async function assertRolesAssignableTx(
  db: PermissionQueries,
  user: AuthenticatedUser,
  roleIds: number[],
  existingRoleIds?: readonly number[],
): Promise<void> {
  const uniqueRoleIds = [...new Set(roleIds)];
  if (uniqueRoleIds.length === 0) return;

  const roles = await db
    .select({ id: sysRoles.id, code: sysRoles.code })
    .from(sysRoles)
    .where(inArray(sysRoles.id, uniqueRoleIds));
  if (roles.length !== uniqueRoleIds.length) {
    throw new BadRequestException("One or more specified roles do not exist");
  }
  if (isSystemAdmin(user)) return;

  const existingSet = new Set(existingRoleIds ?? []);
  const addedRoles = roles.filter((role) => !existingSet.has(role.id));
  if (addedRoles.length === 0) return;

  if (addedRoles.some((role) => PROTECTED_ROLE_CODES.has(role.code))) {
    throw new ForbiddenException("Cannot assign built-in system roles");
  }

  await assertRoleGrantsAssignable(
    db,
    user.userId,
    addedRoles.map((role) => role.id),
  );
}

export async function assertRolesAssignable(
  user: AuthenticatedUser,
  roleIds: number[],
  existingRoleIds?: readonly number[],
): Promise<void> {
  const db = await getDb();
  await assertRolesAssignableTx(db, user, roleIds, existingRoleIds);
}

async function assertRoleGrantsAssignable(
  db: PermissionQueries,
  userId: number,
  roleIds: number[],
) {
  const [
    targetPageRows,
    allowedPageIds,
    targetApiPermissionRows,
    allowedApiPermissionIds,
  ] = await Promise.all([
    db
      .select({ pageId: sysRolePages.pageId })
      .from(sysRolePages)
      .where(inArray(sysRolePages.roleId, roleIds)),
    getUserPageIds(db, userId),
    db
      .select({ apiPermissionId: sysRoleApiPermissions.apiPermissionId })
      .from(sysRoleApiPermissions)
      .where(inArray(sysRoleApiPermissions.roleId, roleIds)),
    getUserApiPermissionIds(db, userId),
  ]);

  if (targetPageRows.some((row) => !allowedPageIds.has(row.pageId))) {
    throw new ForbiddenException(
      "Cannot manage or assign a role with broader menu permissions",
    );
  }

  if (
    targetApiPermissionRows.some(
      (row) => !allowedApiPermissionIds.has(row.apiPermissionId),
    )
  ) {
    throw new ForbiddenException(
      "Cannot manage or assign a role with broader API permissions",
    );
  }
}

export function filterAssignableRoleOptions(
  roles: ReadonlyArray<{ id: number; name: string; code: string }>,
  actorPageIds: ReadonlySet<number>,
  actorApiPermissionIds: ReadonlySet<number>,
  rolePageIdsByRole: ReadonlyMap<number, ReadonlyArray<number>>,
  roleApiPermissionIdsByRole: ReadonlyMap<number, ReadonlyArray<number>>,
): Array<{ id: number; name: string }> {
  return roles
    .filter((role) => {
      if (PROTECTED_ROLE_CODES.has(role.code)) return false;
      const rolePages = rolePageIdsByRole.get(role.id) ?? [];
      if (rolePages.some((pageId) => !actorPageIds.has(pageId))) return false;
      const roleApis = roleApiPermissionIdsByRole.get(role.id) ?? [];
      if (roleApis.some((apiId) => !actorApiPermissionIds.has(apiId))) {
        return false;
      }
      return true;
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

  const candidateIds = roles
    .filter((role) => !PROTECTED_ROLE_CODES.has(role.code))
    .map((role) => role.id);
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
    roles,
    actorPageIds,
    actorApiPermissionIds,
    rolePageMap,
    roleApiMap,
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

  const ownRoleCodes = new Set(user.roles);
  const candidateRoles = mapped.filter(
    (role) => !PROTECTED_ROLE_CODES.has(role.code) && !ownRoleCodes.has(role.code),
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
    ).map((role) => role.id),
  );
  return candidateRoles.filter((role) => assignableIds.has(role.id));
}

export async function getRoleIdsByUserId(userId: number) {
  const db = await getDb();
  const rows = await db
    .select({ roleId: sysUserRoles.roleId })
    .from(sysUserRoles)
    .where(eq(sysUserRoles.userId, userId));
  return rows.map((r) => r.roleId);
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
    if (PROTECTED_ROLE_CODES.has(role.code)) {
      throw new ForbiddenException(
        "Cannot inspect built-in system role permissions",
      );
    }
    await assertRoleGrantsAssignable(db, user.userId, [roleId]);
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
    if (PROTECTED_ROLE_CODES.has(role.code)) {
      throw new ForbiddenException(
        "Cannot inspect built-in system role permissions",
      );
    }
    await assertRoleGrantsAssignable(db, user.userId, [roleId]);
  }

  const rows = await db
    .select({ apiPermissionId: sysRoleApiPermissions.apiPermissionId })
    .from(sysRoleApiPermissions)
    .where(eq(sysRoleApiPermissions.roleId, roleId));

  return { apiPermissionIds: rows.map((row) => row.apiPermissionId) };
}

export async function getRoleById(id: number): Promise<RoleDto> {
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

  return mapRole(row);
}

export async function listRoles(params: {
  name?: string;
  status?: number;
  code?: string;
  page: number;
  limit: number;
  sort?: string;
}) {
  const db = await getDb();
  const { page, limit } = params;

  const conditions: SQL[] = [];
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

  if (PROTECTED_ROLE_CODES.has(params.code)) {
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
  await db.transaction(async (tx) => {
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
      if (PROTECTED_ROLE_CODES.has(changes.code)) {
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
      if (user.roles.includes(existing.code)) {
        throw new ForbiddenException(
          "Cannot modify a role assigned to your own account",
        );
      }
      await assertRoleGrantsAssignable(tx, user.userId, [id]);
    }

    if (Object.values(changes).some((value) => value !== undefined)) {
      await tx
        .update(sysRoles)
        .set({ ...changes, updatedAt: new Date() })
        .where(eq(sysRoles.id, id));
    }
  });

  return getRoleById(id);
}

export async function deleteRole(id: number, user: AuthenticatedUser) {
  const db = await getDb();

  await db.transaction(async (tx) => {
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
      if (user.roles.includes(existing.code)) {
        throw new ForbiddenException(
          "Cannot delete a role assigned to your own account",
        );
      }
      await assertRoleGrantsAssignable(tx, user.userId, [id]);
    }

    const affectedRows = await tx
      .select({ userId: sysUserRoles.userId })
      .from(sysUserRoles)
      .where(eq(sysUserRoles.roleId, id));
    const affectedUserIds = [...new Set(affectedRows.map((row) => row.userId))];

    if (!isSystemAdmin(user) && affectedUserIds.length > 0) {
      const otherAssignments = await tx
        .select({
          userId: sysUserRoles.userId,
          roleCode: sysRoles.code,
        })
        .from(sysUserRoles)
        .innerJoin(sysRoles, eq(sysUserRoles.roleId, sysRoles.id))
        .where(
          and(
            inArray(sysUserRoles.userId, affectedUserIds),
            ne(sysUserRoles.roleId, id),
          ),
        );

      if (otherAssignments.some((row) => row.roleCode === "admin")) {
        throw new ForbiddenException(
          "Cannot delete a role assigned to an administrator account",
        );
      }

      const usersWithOtherRoles = new Set(
        otherAssignments.map((row) => row.userId),
      );
      if (affectedUserIds.some((userId) => !usersWithOtherRoles.has(userId))) {
        throw new ForbiddenException(
          "Cannot delete a role that would reassign users to a built-in role",
        );
      }
    }

    await tx.delete(sysRolePages).where(eq(sysRolePages.roleId, id));
    await tx
      .delete(sysRoleApiPermissions)
      .where(eq(sysRoleApiPermissions.roleId, id));
    await tx.delete(sysUserRoles).where(eq(sysUserRoles.roleId, id));
    await tx.delete(sysRoles).where(eq(sysRoles.id, id));

    await ensureFallbackRole(tx, affectedUserIds);
  });
}

async function ensureFallbackRole(db: any, candidateUserIds: readonly number[]) {
  if (candidateUserIds.length === 0) return;

  const hasRoleRows = await db
    .select({ userId: sysUserRoles.userId })
    .from(sysUserRoles)
    .where(inArray(sysUserRoles.userId, [...candidateUserIds]));
  const hasRoleIds = new Set(
    hasRoleRows.map((r: { userId: number }) => r.userId),
  );
  const orphanUserIds = candidateUserIds.filter((uid) => !hasRoleIds.has(uid));
  if (orphanUserIds.length === 0) return;

  const [commonRole] = await db
    .select({ id: sysRoles.id })
    .from(sysRoles)
    .where(eq(sysRoles.code, "common"))
    .limit(1);
  if (!commonRole) return;

  for (const userId of orphanUserIds) {
    await db.insert(sysUserRoles).values({ userId, roleId: commonRole.id });
  }
}

export async function saveRoleMenu(
  id: number,
  menuIds: number[],
  homePageId: number | null,
  user: AuthenticatedUser,
) {
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [role] = await tx
      .select({ code: sysRoles.code, homePageId: sysRoles.homePageId })
      .from(sysRoles)
      .where(eq(sysRoles.id, id))
      .for("update");
    if (!role) {
      throw new NotFoundException("Role not found");
    }
    assertMutableRole(role.code);

    if (!isSystemAdmin(user)) {
      if (user.roles.includes(role.code)) {
        throw new ForbiddenException(
          "Cannot modify permissions of a role assigned to your own account",
        );
      }
      await assertRoleGrantsAssignable(tx, user.userId, [id]);
    }

    const rows = await tx
      .select({ pageId: sysRolePages.pageId })
      .from(sysRolePages)
      .where(eq(sysRolePages.roleId, id));
    const existingIds = rows.map((row) => row.pageId);
    const editableIds = isSystemAdmin(user)
      ? undefined
      : await getUserPageIds(tx, user.userId);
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
        const finalIds = new Set(existingIds);
        for (const pageId of removed) finalIds.delete(pageId);
        for (const pageId of added) finalIds.add(pageId);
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
  });
}

export async function saveRoleApiPermissions(
  id: number,
  apiPermissionIds: number[],
  user: AuthenticatedUser,
) {
  const db = await getDb();
  await db.transaction(async (tx) => {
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
    if (PROTECTED_ROLE_CODES.has(role.code) && !isSystemAdmin(user)) {
      throw new ForbiddenException(
        "Only administrators can update built-in role API permissions",
      );
    }
    if (!isSystemAdmin(user)) {
      if (user.roles.includes(role.code)) {
        throw new ForbiddenException(
          "Cannot modify permissions of a role assigned to your own account",
        );
      }
      await assertRoleGrantsAssignable(tx, user.userId, [id]);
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
    const rows = await tx
      .select({ apiPermissionId: sysRoleApiPermissions.apiPermissionId })
      .from(sysRoleApiPermissions)
      .where(eq(sysRoleApiPermissions.roleId, id));
    const editableIds = isSystemAdmin(user)
      ? undefined
      : await getUserApiPermissionIds(tx, user.userId);
    const { added, removed } = resolveGrantChanges(
      rows.map((row) => row.apiPermissionId),
      requestedIds,
      editableIds,
      "Cannot grant API permissions outside your own scope",
    );
    if (definitions.length !== requestedIds.length) {
      throw new BadRequestException(
        "API permissions contain non-existent permission IDs",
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
  });
}
