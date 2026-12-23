import {
  eq,
  like,
  and,
  or,
  count,
  asc,
  desc,
  inArray,
  ne,
  notInArray,
  type SQL,
} from "drizzle-orm";
import bcrypt from "bcryptjs";
import { PASSWORD_HASH_ROUNDS } from "../auth";
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "../common/exception";
import { buildPagination, toIsoTimestamp } from "../common/schemas";
import { getDb } from "../db";
import {
  authAccounts,
  authSessions,
  authUsers,
  sysApiPermissions,
  sysOnlineUsers,
  sysPages,
  sysRoleApiPermissions,
  sysRolePages,
  sysRoles,
  sysUserRoles,
  sysUsers,
} from "../db/schema";
import type { AuthenticatedUser } from "../middlewares/auth";
import { assertButtonPermission, isSystemAdmin } from "../middlewares/rbac";
import {
  getUserOnlineUserIds,
  removeUserCredentialByOnlineUserId,
} from "@hono-elplus-admin/redis";
import { parseSort } from "./list-sort";
import { selectSessionsToEvictOnSingleSessionEnable } from "./online-session";
import { assertRolesAssignableTx } from "./role.service";
import {
  evaluateUserManagementGuard,
  type UserManagementAction,
} from "./user-guard";

export interface UserDto {
  id: number;
  username: string;
  email: string;
  status: number;
  singleSession: number;
  roleIds: number[];
  roles: string[];
  remark: string;
  createdAt: string;
}

async function loadUserEffectivePermissionIds(
  db: any,
  userId: number,
  options: { includeDisabledRoles?: boolean } = {},
) {
  const roleCondition = options.includeDisabledRoles
    ? eq(sysUserRoles.userId, userId)
    : and(eq(sysUserRoles.userId, userId), eq(sysRoles.status, 1));
  const pageCondition = options.includeDisabledRoles
    ? eq(sysUserRoles.userId, userId)
    : and(
        eq(sysUserRoles.userId, userId),
        eq(sysRoles.status, 1),
        eq(sysPages.status, 1),
      );
  const apiCondition = options.includeDisabledRoles
    ? eq(sysUserRoles.userId, userId)
    : and(
        eq(sysUserRoles.userId, userId),
        eq(sysRoles.status, 1),
        eq(sysApiPermissions.status, 1),
      );

  const [roleRows, pageRows, apiRows] = await Promise.all([
    db
      .select({ code: sysRoles.code })
      .from(sysUserRoles)
      .innerJoin(sysRoles, eq(sysUserRoles.roleId, sysRoles.id))
      .where(roleCondition),
    db
      .select({ pageId: sysRolePages.pageId })
      .from(sysRolePages)
      .innerJoin(sysUserRoles, eq(sysRolePages.roleId, sysUserRoles.roleId))
      .innerJoin(sysRoles, eq(sysRolePages.roleId, sysRoles.id))
      .innerJoin(sysPages, eq(sysRolePages.pageId, sysPages.id))
      .where(pageCondition),
    db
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
      .where(apiCondition),
  ]);

  return {
    roleCodes: roleRows.map((row: { code: string }) => row.code),
    pageIds: pageRows.map((row: { pageId: number }) => row.pageId),
    apiPermissionIds: apiRows.map(
      (row: { apiPermissionId: number }) => row.apiPermissionId,
    ),
  };
}

export async function assertCanManageUser(
  actor: AuthenticatedUser,
  targetUserId: number,
  action: UserManagementAction,
  dbOrTx?: any,
): Promise<void> {
  const db = dbOrTx ?? (await getDb());
  const [targetUser] = await db
    .select({ id: sysUsers.id })
    .from(sysUsers)
    .where(eq(sysUsers.id, targetUserId))
    .limit(1);
  if (!targetUser) {
    throw new NotFoundException("User not found");
  }

  const actorIsAdmin = isSystemAdmin(actor);
  const [targetPerms, actorPerms] = await Promise.all([
    loadUserEffectivePermissionIds(db, targetUserId, {
      includeDisabledRoles: true,
    }),
    actorIsAdmin
      ? Promise.resolve({ roleCodes: [], pageIds: [], apiPermissionIds: [] })
      : loadUserEffectivePermissionIds(db, actor.userId),
  ]);

  const result = evaluateUserManagementGuard({
    actorUserId: actor.userId,
    actorIsAdmin,
    targetUserId,
    targetRoleCodes: targetPerms.roleCodes,
    targetPageIds: targetPerms.pageIds,
    actorPageIds: new Set(actorPerms.pageIds),
    targetApiPermissionIds: targetPerms.apiPermissionIds,
    actorApiPermissionIds: new Set(actorPerms.apiPermissionIds),
    action,
  });

  if (!result.allowed) {
    throw new ForbiddenException(result.message);
  }
}

async function revokeUserSessionsTx(
  tx: any,
  userIds: number[],
): Promise<number[]> {
  if (userIds.length === 0) return [];

  const linkedAuthUsers = await tx
    .select({ id: authUsers.id })
    .from(authUsers)
    .where(inArray(authUsers.legacyUserId, userIds));
  const authUserIds = linkedAuthUsers.map((row: { id: string }) => row.id);
  if (authUserIds.length > 0) {
    await tx
      .delete(authSessions)
      .where(inArray(authSessions.userId, authUserIds));
  }

  const onlineUsers = await tx
    .select({ id: sysOnlineUsers.id })
    .from(sysOnlineUsers)
    .where(inArray(sysOnlineUsers.userId, userIds));
  await tx
    .delete(sysOnlineUsers)
    .where(inArray(sysOnlineUsers.userId, userIds));
  return onlineUsers.map((row: { id: number }) => row.id);
}

async function attachRolesToUsers(
  db: any,
  users: Array<{
    id: number;
    username: string;
    email: string | null;
    status: number | null;
    singleSession: number | null;
    remark: string | null;
    createdAt: Date | null;
  }>,
): Promise<UserDto[]> {
  const userIds = users.map((u) => u.id);
  const userRoles =
    userIds.length > 0
      ? await db
          .select({
            userId: sysUserRoles.userId,
            code: sysRoles.code,
            roleId: sysUserRoles.roleId,
          })
          .from(sysUserRoles)
          .innerJoin(sysRoles, eq(sysUserRoles.roleId, sysRoles.id))
          .where(inArray(sysUserRoles.userId, userIds))
      : [];

  const rolesByUser: Record<number, { codes: string[]; ids: number[] }> = {};
  for (const ur of userRoles) {
    if (!rolesByUser[ur.userId]) {
      rolesByUser[ur.userId] = { codes: [], ids: [] };
    }
    rolesByUser[ur.userId].codes.push(ur.code);
    rolesByUser[ur.userId].ids.push(ur.roleId);
  }

  return users.map((u) => ({
    id: u.id,
    username: u.username,
    email: u.email || "",
    status: u.status ?? 1,
    singleSession: u.singleSession ?? 0,
    roleIds: rolesByUser[u.id]?.ids || [],
    roles: rolesByUser[u.id]?.codes || [],
    remark: u.remark || "",
    createdAt: toIsoTimestamp(u.createdAt),
  }));
}

export async function getUserById(
  id: number,
  actor?: AuthenticatedUser,
): Promise<UserDto> {
  const db = await getDb();
  const rows = await db
    .select({
      id: sysUsers.id,
      username: sysUsers.username,
      email: sysUsers.email,
      status: sysUsers.status,
      singleSession: sysUsers.singleSession,
      remark: sysUsers.remark,
      createdAt: sysUsers.createdAt,
    })
    .from(sysUsers)
    .where(eq(sysUsers.id, id))
    .limit(1);

  if (rows.length === 0) {
    throw new NotFoundException("User not found");
  }

  if (actor && !isSystemAdmin(actor) && actor.userId !== id) {
    await assertCanManageUser(actor, id, "update", db);
  }

  const [user] = await attachRolesToUsers(db, rows);
  return user;
}

export async function listUsers(
  params: {
    q?: string;
    username?: string;
    status?: number;
    email?: string;
    page: number;
    limit: number;
    sort?: string;
  },
  actor?: AuthenticatedUser,
) {
  const db = await getDb();
  const { page, limit } = params;

  const conditions: Array<SQL | undefined> = [];
  if (actor && !isSystemAdmin(actor)) {
    const adminUserRows = await db
      .selectDistinct({ userId: sysUserRoles.userId })
      .from(sysUserRoles)
      .innerJoin(sysRoles, eq(sysUserRoles.roleId, sysRoles.id))
      .where(eq(sysRoles.code, "admin"));
    const adminUserIds = adminUserRows.map((row) => row.userId);
    if (adminUserIds.length > 0) {
      conditions.push(notInArray(sysUsers.id, adminUserIds));
    }
  }
  if (params.q) {
    conditions.push(
      or(
        like(sysUsers.username, `%${params.q}%`),
        like(sysUsers.email, `%${params.q}%`),
      ),
    );
  }
  if (params.username) {
    conditions.push(like(sysUsers.username, `%${params.username}%`));
  }
  if (params.status !== undefined && params.status !== null) {
    conditions.push(eq(sysUsers.status, params.status));
  }
  if (params.email) {
    conditions.push(like(sysUsers.email, `%${params.email}%`));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ count: total }] = await db
    .select({ count: count() })
    .from(sysUsers)
    .where(whereClause);

  const offset = (page - 1) * limit;
  const sort = parseSort(params.sort, ["createdAt"], "id");
  const rows = await db
    .select({
      id: sysUsers.id,
      username: sysUsers.username,
      email: sysUsers.email,
      status: sysUsers.status,
      singleSession: sysUsers.singleSession,
      remark: sysUsers.remark,
      createdAt: sysUsers.createdAt,
    })
    .from(sysUsers)
    .where(whereClause)
    .orderBy(
      sort.field === "id"
        ? desc(sysUsers.id)
        : sort.direction === "asc"
          ? asc(sysUsers.createdAt)
          : desc(sysUsers.createdAt),
      ...(sort.field === "id"
        ? []
        : [sort.direction === "asc" ? asc(sysUsers.id) : desc(sysUsers.id)]),
    )
    .limit(limit)
    .offset(offset);

  const items = await attachRolesToUsers(db, rows);
  return {
    items,
    pagination: buildPagination(page, limit, total),
  };
}

export async function createUser(
  params: {
    username: string;
    password: string;
    email?: string;
    status?: number;
    singleSession?: number;
    roleIds?: number[];
    remark?: string;
  },
  actor?: AuthenticatedUser,
) {
  const db = await getDb();
  const hashedPassword = await bcrypt.hash(params.password, PASSWORD_HASH_ROUNDS);

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: sysUsers.id })
      .from(sysUsers)
      .where(eq(sysUsers.username, params.username))
      .limit(1);
    if (existing) {
      throw new ConflictException("Username already exists");
    }

    const uniqueRoleIds = [...new Set(params.roleIds ?? [])];
    if (actor && params.roleIds !== undefined) {
      await assertRolesAssignableTx(tx, actor, uniqueRoleIds);
    }

    const [result] = await tx.insert(sysUsers).values({
      username: params.username,
      password: hashedPassword,
      email: params.email || null,
      status: params.status ?? 1,
      singleSession: params.singleSession ?? 0,
      remark: params.remark || null,
    } as typeof sysUsers.$inferInsert);

    const userId = Number(result.insertId);
    if (uniqueRoleIds.length > 0) {
      await tx
        .insert(sysUserRoles)
        .values(uniqueRoleIds.map((roleId) => ({ userId, roleId })));
    }

    return { id: userId };
  });
}

export async function updateUser(
  params: {
    id: number;
    username?: string;
    email?: string;
    status?: number;
    singleSession?: number;
    roleIds?: number[];
    remark?: string;
  },
  actor?: AuthenticatedUser,
): Promise<UserDto> {
  const db = await getDb();
  const {
    revokedOnlineIds,
    replacedOnlineIds,
    keepOnlineId,
    enforceSingleSessionEvict,
  } = await db.transaction(
    async (tx) => {
      const [existing] = await tx
        .select({
          id: sysUsers.id,
          status: sysUsers.status,
          singleSession: sysUsers.singleSession,
        })
        .from(sysUsers)
        .where(eq(sysUsers.id, params.id))
        .for("update");
      if (!existing) {
        throw new NotFoundException("User not found");
      }

      if (actor) {
        await assertCanManageUser(
          actor,
          params.id,
          params.status === 0 ? "disable" : "update",
          tx,
        );
        if (
          !isSystemAdmin(actor) &&
          actor.userId === params.id &&
          params.singleSession !== undefined &&
          params.singleSession !== (existing.singleSession ?? 0)
        ) {
          throw new ForbiddenException(
            "Cannot modify single-session policy on your own account",
          );
        }
      }

      if (params.username !== undefined) {
        const [sameUsername] = await tx
          .select({ id: sysUsers.id })
          .from(sysUsers)
          .where(eq(sysUsers.username, params.username))
          .limit(1);
        if (sameUsername && sameUsername.id !== params.id) {
          throw new ConflictException("Username already exists");
        }
      }

      const now = new Date();
      const updateData: Record<string, any> = {};
      if (params.username !== undefined) updateData.username = params.username;
      if (params.email !== undefined) updateData.email = params.email || null;
      if (params.status !== undefined) updateData.status = params.status;
      if (params.singleSession !== undefined) {
        updateData.singleSession = params.singleSession;
      }
      if (params.remark !== undefined) updateData.remark = params.remark;

      if (Object.keys(updateData).length > 0) {
        updateData.updatedAt = now;
        await tx
          .update(sysUsers)
          .set(updateData as Partial<typeof sysUsers.$inferInsert>)
          .where(eq(sysUsers.id, params.id));
      }

      if (params.username !== undefined) {
        await tx
          .update(authUsers)
          .set({ name: params.username, updatedAt: now } as Partial<
            typeof authUsers.$inferInsert
          >)
          .where(eq(authUsers.legacyUserId, params.id));
        await tx
          .update(sysOnlineUsers)
          .set({ username: params.username } as Partial<
            typeof sysOnlineUsers.$inferInsert
          >)
          .where(eq(sysOnlineUsers.userId, params.id));
      }

      if (params.roleIds !== undefined) {
        const existingRoleRows = await tx
          .select({ roleId: sysUserRoles.roleId })
          .from(sysUserRoles)
          .where(eq(sysUserRoles.userId, params.id));
        const existingRoleIds = existingRoleRows.map((row) => row.roleId);
        const existingSet = new Set(existingRoleIds);
        const uniqueRoleIds = [...new Set(params.roleIds)];
        const rolesChanged =
          uniqueRoleIds.length !== existingSet.size ||
          uniqueRoleIds.some((roleId) => !existingSet.has(roleId));

        if (rolesChanged) {
          if (actor) {
            if (!isSystemAdmin(actor) && actor.userId === params.id) {
              throw new ForbiddenException(
                "Cannot modify role assignments on your own account",
              );
            }
            await assertButtonPermission(actor, "system-user:assign-role");
            await assertRolesAssignableTx(
              tx,
              actor,
              uniqueRoleIds,
              existingRoleIds,
            );
          }

          const [adminRole] = await tx
            .select({ id: sysRoles.id })
            .from(sysRoles)
            .where(eq(sysRoles.code, "admin"))
            .limit(1);
          if (adminRole) {
            const currentlyHasAdmin = existingSet.has(adminRole.id);
            const removingAdmin =
              currentlyHasAdmin && !uniqueRoleIds.includes(adminRole.id);
            if (removingAdmin) {
              if (actor && actor.userId === params.id) {
                throw new ForbiddenException(
                  "Cannot remove the administrator role from your own account",
                );
              }
              const otherAdmins = await tx
                .select({ userId: sysUserRoles.userId })
                .from(sysUserRoles)
                .innerJoin(sysUsers, eq(sysUserRoles.userId, sysUsers.id))
                .where(
                  and(
                    eq(sysUserRoles.roleId, adminRole.id),
                    eq(sysUsers.status, 1),
                  ),
                );
              if (
                otherAdmins.filter((row) => row.userId !== params.id).length ===
                0
              ) {
                throw new ForbiddenException(
                  "At least one active administrator account must remain",
                );
              }
            }
          }

          await tx
            .delete(sysUserRoles)
            .where(eq(sysUserRoles.userId, params.id));
          if (uniqueRoleIds.length > 0) {
            await tx
              .insert(sysUserRoles)
              .values(
                uniqueRoleIds.map((roleId) => ({ userId: params.id, roleId })),
              );
          }
        }
      }

      if (params.status === 0) {
        return {
          revokedOnlineIds: await revokeUserSessionsTx(tx, [params.id]),
          replacedOnlineIds: [] as number[],
          keepOnlineId: null as number | null,
          enforceSingleSessionEvict: false,
        };
      }

      if ((existing.singleSession ?? 0) !== 1 && params.singleSession === 1) {
        const onlineRows = await tx
          .select({
            id: sysOnlineUsers.id,
            sessionId: sysOnlineUsers.sessionId,
            loginTime: sysOnlineUsers.loginTime,
          })
          .from(sysOnlineUsers)
          .where(eq(sysOnlineUsers.userId, params.id));
        const toEvict = selectSessionsToEvictOnSingleSessionEnable(onlineRows);
        const evictIdSet = new Set(toEvict.map((item) => item.id));
        const keptOnlineRow = onlineRows.find((row) => !evictIdSet.has(row.id));

        const [linkedAuthUser] = await tx
          .select({ id: authUsers.id })
          .from(authUsers)
          .where(eq(authUsers.legacyUserId, params.id))
          .limit(1);

        let keepSessionId = keptOnlineRow?.sessionId ?? null;
        if (linkedAuthUser) {
          if (!keepSessionId) {
            const [latestSession] = await tx
              .select({ id: authSessions.id })
              .from(authSessions)
              .where(eq(authSessions.userId, linkedAuthUser.id))
              .orderBy(desc(authSessions.createdAt), desc(authSessions.id))
              .limit(1);
            keepSessionId = latestSession?.id ?? null;
          }

          if (keepSessionId) {
            await tx
              .delete(authSessions)
              .where(
                and(
                  eq(authSessions.userId, linkedAuthUser.id),
                  ne(authSessions.id, keepSessionId),
                ),
              );
          }
        }

        const evictIds = toEvict.map((item) => item.id);
        if (evictIds.length > 0) {
          await tx
            .delete(sysOnlineUsers)
            .where(inArray(sysOnlineUsers.id, evictIds));
        }

        return {
          revokedOnlineIds: [] as number[],
          replacedOnlineIds: evictIds,
          keepOnlineId: keptOnlineRow?.id ?? null,
          enforceSingleSessionEvict: true,
        };
      }

      return {
        revokedOnlineIds: [] as number[],
        replacedOnlineIds: [] as number[],
        keepOnlineId: null as number | null,
        enforceSingleSessionEvict: false,
      };
    },
  );

  if (revokedOnlineIds.length > 0) {
    await Promise.all(
      revokedOnlineIds.map((onlineUserId) =>
        removeUserCredentialByOnlineUserId(onlineUserId, { userId: params.id }),
      ),
    );
  }
  if (enforceSingleSessionEvict) {
    const redisOnlineIds = await getUserOnlineUserIds(params.id);
    const idsToEvict = [
      ...new Set([...replacedOnlineIds, ...redisOnlineIds]),
    ].filter((onlineUserId) => onlineUserId !== keepOnlineId);
    if (idsToEvict.length > 0) {
      await Promise.all(
        idsToEvict.map((onlineUserId) =>
          removeUserCredentialByOnlineUserId(onlineUserId, {
            reason: "replaced",
            userId: params.id,
          }),
        ),
      );
    }
  }

  return getUserById(params.id);
}

async function deleteLinkedAuthRecordsTx(
  tx: any,
  userIds: number[],
): Promise<void> {
  if (userIds.length === 0) return;

  const linkedAuthUsers = await tx
    .select({ id: authUsers.id })
    .from(authUsers)
    .where(inArray(authUsers.legacyUserId, userIds));
  const authUserIds = linkedAuthUsers.map((row: { id: string }) => row.id);
  if (authUserIds.length === 0) return;

  await tx
    .delete(authAccounts)
    .where(inArray(authAccounts.userId, authUserIds));
  await tx.delete(authUsers).where(inArray(authUsers.id, authUserIds));
}

export async function deleteUser(id: number, actor: AuthenticatedUser) {
  const db = await getDb();
  const revokedOnlineIds = await db.transaction(async (tx) => {
    await assertCanManageUser(actor, id, "delete", tx);

    const onlineIds = await revokeUserSessionsTx(tx, [id]);
    await deleteLinkedAuthRecordsTx(tx, [id]);
    await tx.delete(sysUserRoles).where(eq(sysUserRoles.userId, id));
    await tx.delete(sysUsers).where(eq(sysUsers.id, id));
    return onlineIds;
  });

  if (revokedOnlineIds.length > 0) {
    await Promise.all(
      revokedOnlineIds.map((onlineUserId) =>
        removeUserCredentialByOnlineUserId(onlineUserId),
      ),
    );
  }
}

export async function batchDeleteUser(ids: number[], actor: AuthenticatedUser) {
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length === 0) return;

  const db = await getDb();
  const revokedOnlineIds = await db.transaction(async (tx) => {
    for (const id of uniqueIds) {
      await assertCanManageUser(actor, id, "delete", tx);
    }

    const onlineIds = await revokeUserSessionsTx(tx, uniqueIds);
    await deleteLinkedAuthRecordsTx(tx, uniqueIds);
    await tx
      .delete(sysUserRoles)
      .where(inArray(sysUserRoles.userId, uniqueIds));
    await tx.delete(sysUsers).where(inArray(sysUsers.id, uniqueIds));
    return onlineIds;
  });

  if (revokedOnlineIds.length > 0) {
    await Promise.all(
      revokedOnlineIds.map((onlineUserId) =>
        removeUserCredentialByOnlineUserId(onlineUserId),
      ),
    );
  }
}
