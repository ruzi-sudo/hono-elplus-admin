import {
  eq,
  like,
  and,
  or,
  count,
  asc,
  desc,
  inArray,
  isNull,
  ne,
  type SQL,
} from "drizzle-orm";
import bcrypt from "bcryptjs";
import { PASSWORD_HASH_ROUNDS } from "../auth";
import {
  BadRequestException,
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
  sysUsers,
} from "../db/schema";
import type { AuthenticatedUser } from "../middlewares/auth";
import { assertButtonPermission, isSystemAdmin } from "../middlewares/rbac";
import {
  getRedisClient,
  getUserOnlineUserIds,
  removeUserCredentialByOnlineUserId,
} from "@hono-elplus-admin/redis";
import { parseSort } from "./list-sort";
import { selectSessionsToEvictOnSingleSessionEnable } from "./online-session";
import { assertRoleAssignableTx } from "./role.service";
import {
  clearRevokedOnlineCredentials,
  revokeUserSessionsTx,
  type RevokedOnlineSession,
} from "./session-revocation";
import {
  evaluateUserManagementGuard,
  selectStrictlyLowerRoleIds,
  type UserManagementAction,
} from "./user-guard";

export interface UserDto {
  id: number;
  username: string;
  email: string;
  status: number;
  singleSession: number;
  twoFactorEnabled: number;
  twoFactorConfirmedAt: string | null;
  roleId: number | null;
  roleCode: string;
  roleName: string;
  remark: string;
  createdAt: string;
}

function mapUserRow(row: {
  id: number;
  username: string;
  email: string | null;
  status: number | null;
  singleSession: number | null;
  twoFactorEnabled: number | null;
  twoFactorConfirmedAt: Date | null;
  roleId: number | null;
  roleCode: string | null;
  roleName: string | null;
  remark: string | null;
  createdAt: Date | null;
}): UserDto {
  const twoFactorEnabled = (row.twoFactorEnabled ?? 0) === 1 ? 1 : 0;
  return {
    id: row.id,
    username: row.username,
    email: row.email || "",
    status: row.status ?? 1,
    singleSession: row.singleSession ?? 0,
    twoFactorEnabled,
    twoFactorConfirmedAt:
      twoFactorEnabled === 1 && row.twoFactorConfirmedAt
        ? row.twoFactorConfirmedAt.toISOString()
        : null,
    roleId: row.roleId ?? null,
    roleCode: row.roleCode || "",
    roleName: row.roleName || "",
    remark: row.remark || "",
    createdAt: toIsoTimestamp(row.createdAt),
  };
}

async function loadUserEffectivePermissionIds(
  db: any,
  userId: number,
  options: { includeDisabledRoles?: boolean } = {},
) {
  const [roleRow] = await db
    .select({
      roleId: sysRoles.id,
      code: sysRoles.code,
      status: sysRoles.status,
    })
    .from(sysUsers)
    .innerJoin(sysRoles, eq(sysUsers.roleId, sysRoles.id))
    .where(eq(sysUsers.id, userId))
    .limit(1);

  if (!roleRow) {
    return {
      roleCode: null as string | null,
      pageIds: [] as number[],
      apiPermissionIds: [] as number[],
    };
  }

  if (!options.includeDisabledRoles && roleRow.status !== 1) {
    return {
      roleCode: null as string | null,
      pageIds: [] as number[],
      apiPermissionIds: [] as number[],
    };
  }

  const pageCondition = options.includeDisabledRoles
    ? eq(sysRolePages.roleId, roleRow.roleId)
    : and(eq(sysRolePages.roleId, roleRow.roleId), eq(sysPages.status, 1));
  const apiCondition = options.includeDisabledRoles
    ? eq(sysRoleApiPermissions.roleId, roleRow.roleId)
    : and(
        eq(sysRoleApiPermissions.roleId, roleRow.roleId),
        eq(sysApiPermissions.status, 1),
      );

  const [pageRows, apiRows] = await Promise.all([
    db
      .select({ pageId: sysRolePages.pageId })
      .from(sysRolePages)
      .innerJoin(sysPages, eq(sysRolePages.pageId, sysPages.id))
      .where(pageCondition),
    db
      .select({ apiPermissionId: sysRoleApiPermissions.apiPermissionId })
      .from(sysRoleApiPermissions)
      .innerJoin(
        sysApiPermissions,
        eq(sysRoleApiPermissions.apiPermissionId, sysApiPermissions.id),
      )
      .where(apiCondition),
  ]);

  return {
    roleCode: roleRow.code as string,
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
      ? Promise.resolve({
          roleCode: null as string | null,
          pageIds: [] as number[],
          apiPermissionIds: [] as number[],
        })
      : loadUserEffectivePermissionIds(db, actor.userId),
  ]);

  const result = evaluateUserManagementGuard({
    actorUserId: actor.userId,
    actorIsAdmin,
    targetUserId,
    targetRoleCode: targetPerms.roleCode,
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

export async function buildNonAdminVisibleUserCondition(
  db: any,
  actor: AuthenticatedUser,
): Promise<SQL> {
  const [actorPerms, allRoles, rolePageRows, roleApiRows] = await Promise.all([
    loadUserEffectivePermissionIds(db, actor.userId),
    db.select({ id: sysRoles.id, code: sysRoles.code }).from(sysRoles),
    db
      .select({ roleId: sysRolePages.roleId, pageId: sysRolePages.pageId })
      .from(sysRolePages),
    db
      .select({
        roleId: sysRoleApiPermissions.roleId,
        apiPermissionId: sysRoleApiPermissions.apiPermissionId,
      })
      .from(sysRoleApiPermissions),
  ]);

  const rolePageMap = new Map<number, number[]>();
  for (const row of rolePageRows as Array<{ roleId: number; pageId: number }>) {
    const list = rolePageMap.get(row.roleId) ?? [];
    list.push(row.pageId);
    rolePageMap.set(row.roleId, list);
  }

  const roleApiMap = new Map<number, number[]>();
  for (const row of roleApiRows as Array<{
    roleId: number;
    apiPermissionId: number;
  }>) {
    const list = roleApiMap.get(row.roleId) ?? [];
    list.push(row.apiPermissionId);
    roleApiMap.set(row.roleId, list);
  }

  const lowerRoleIds = selectStrictlyLowerRoleIds(
    allRoles,
    new Set(actorPerms.pageIds),
    new Set(actorPerms.apiPermissionIds),
    rolePageMap,
    roleApiMap,
  );

  const branches: SQL[] = [eq(sysUsers.id, actor.userId)];
  if (
    actorPerms.pageIds.length > 0 ||
    actorPerms.apiPermissionIds.length > 0
  ) {
    branches.push(isNull(sysUsers.roleId));
  }
  if (lowerRoleIds.length > 0) {
    branches.push(inArray(sysUsers.roleId, lowerRoleIds));
  }

  return branches.length === 1 ? branches[0] : or(...branches)!;
}

export async function getUserById(
  id: number,
  actor?: AuthenticatedUser,
): Promise<UserDto> {
  const db = await getDb();
  const [row] = await db
    .select({
      id: sysUsers.id,
      username: sysUsers.username,
      email: sysUsers.email,
      status: sysUsers.status,
      singleSession: sysUsers.singleSession,
      twoFactorEnabled: sysUsers.twoFactorEnabled,
      twoFactorConfirmedAt: sysUsers.twoFactorConfirmedAt,
      roleId: sysRoles.id,
      roleCode: sysRoles.code,
      roleName: sysRoles.name,
      remark: sysUsers.remark,
      createdAt: sysUsers.createdAt,
    })
    .from(sysUsers)
    .leftJoin(sysRoles, eq(sysUsers.roleId, sysRoles.id))
    .where(eq(sysUsers.id, id))
    .limit(1);

  if (!row) {
    throw new NotFoundException("User not found");
  }

  if (actor && !isSystemAdmin(actor) && actor.userId !== id) {
    await assertCanManageUser(actor, id, "update", db);
  }

  return mapUserRow(row);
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
    conditions.push(await buildNonAdminVisibleUserCondition(db, actor));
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
      twoFactorEnabled: sysUsers.twoFactorEnabled,
      twoFactorConfirmedAt: sysUsers.twoFactorConfirmedAt,
      roleId: sysRoles.id,
      roleCode: sysRoles.code,
      roleName: sysRoles.name,
      remark: sysUsers.remark,
      createdAt: sysUsers.createdAt,
    })
    .from(sysUsers)
    .leftJoin(sysRoles, eq(sysUsers.roleId, sysRoles.id))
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

  return {
    items: rows.map(mapUserRow),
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
    twoFactorEnabled?: number;
    roleId?: number | null;
    remark?: string;
  },
  actor?: AuthenticatedUser,
) {
  const db = await getDb();
  const hashedPassword = await bcrypt.hash(
    params.password,
    PASSWORD_HASH_ROUNDS,
  );

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: sysUsers.id })
      .from(sysUsers)
      .where(eq(sysUsers.username, params.username))
      .limit(1);
    if (existing) {
      throw new ConflictException("Username already exists");
    }

    const nextRoleId = params.roleId ?? null;
    if (actor && params.roleId !== undefined) {
      await assertRoleAssignableTx(tx, actor, nextRoleId);
    } else if (nextRoleId !== null) {
      const [role] = await tx
        .select({ id: sysRoles.id })
        .from(sysRoles)
        .where(eq(sysRoles.id, nextRoleId))
        .limit(1);
      if (!role) {
        throw new BadRequestException("Specified role does not exist");
      }
    }

    const [result] = await tx.insert(sysUsers).values({
      username: params.username,
      password: hashedPassword,
      email: params.email || null,
      status: params.status ?? 1,
      singleSession: params.singleSession ?? 0,
      twoFactorEnabled: params.twoFactorEnabled === 1 ? 1 : 0,
      roleId: nextRoleId,
      remark: params.remark || null,
    } as typeof sysUsers.$inferInsert);

    return { id: Number(result.insertId) };
  });
}

export async function updateUser(
  params: {
    id: number;
    username?: string;
    email?: string;
    status?: number;
    singleSession?: number;
    twoFactorEnabled?: number;
    roleId?: number | null;
    remark?: string;
  },
  actor?: AuthenticatedUser,
): Promise<UserDto> {
  const db = await getDb();
  const {
    revokedOnlineSessions,
    replacedOnlineIds,
    keepOnlineId,
    enforceSingleSessionEvict,
    shouldClearPendingTwoFactorSetup,
  } = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        id: sysUsers.id,
        status: sysUsers.status,
        singleSession: sysUsers.singleSession,
        twoFactorEnabled: sysUsers.twoFactorEnabled,
        twoFactorSecret: sysUsers.twoFactorSecret,
        roleId: sysUsers.roleId,
      })
      .from(sysUsers)
      .where(eq(sysUsers.id, params.id))
      .for("update");
    if (!existing) {
      throw new NotFoundException("User not found");
    }

    const currentTwoFactorEnabled =
      (existing.twoFactorEnabled ?? 0) === 1 ? 1 : 0;
    const nextTwoFactorEnabled =
      params.twoFactorEnabled === undefined
        ? undefined
        : params.twoFactorEnabled === 1
          ? 1
          : 0;
    const twoFactorChanged =
      nextTwoFactorEnabled !== undefined &&
      nextTwoFactorEnabled !== currentTwoFactorEnabled;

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
      if (twoFactorChanged) {
        if (!isSystemAdmin(actor) && actor.userId === params.id) {
          throw new ForbiddenException(
            "Use account profile settings to manage your own two-factor authentication",
          );
        }
        if (
          actor.userId === params.id &&
          nextTwoFactorEnabled === 0 &&
          Boolean(existing.twoFactorSecret)
        ) {
          throw new ForbiddenException(
            "Use account profile settings to disable your own two-factor authentication",
          );
        }
        if (nextTwoFactorEnabled === 0 && actor.userId !== params.id) {
          await assertButtonPermission(actor, "system-user:reset-2fa");
        }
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
    if (twoFactorChanged) {
      if (nextTwoFactorEnabled === 1) {
        updateData.twoFactorEnabled = 1;
      } else {
        updateData.twoFactorEnabled = 0;
        updateData.twoFactorSecret = null;
        updateData.twoFactorBackupCodes = null;
        updateData.twoFactorConfirmedAt = null;
      }
    }
    if (params.remark !== undefined) updateData.remark = params.remark;

    let roleChanged = false;
    if (params.roleId !== undefined) {
      const currentRoleId = existing.roleId ?? null;
      const nextRoleId = params.roleId;
      roleChanged = nextRoleId !== currentRoleId;

      if (roleChanged) {
        if (actor) {
          if (!isSystemAdmin(actor) && actor.userId === params.id) {
            throw new ForbiddenException(
              "Cannot modify role assignment on your own account",
            );
          }
          await assertButtonPermission(actor, "system-user:assign-role");
          await assertRoleAssignableTx(tx, actor, nextRoleId, currentRoleId);
        } else if (nextRoleId !== null) {
          const [role] = await tx
            .select({ id: sysRoles.id })
            .from(sysRoles)
            .where(eq(sysRoles.id, nextRoleId))
            .limit(1);
          if (!role) {
            throw new BadRequestException("Specified role does not exist");
          }
        }

        const [adminRole] = await tx
          .select({ id: sysRoles.id })
          .from(sysRoles)
          .where(eq(sysRoles.code, "admin"))
          .limit(1);
        if (
          adminRole &&
          currentRoleId === adminRole.id &&
          nextRoleId !== adminRole.id
        ) {
          if (actor && actor.userId === params.id) {
            throw new ForbiddenException(
              "Cannot remove the administrator role from your own account",
            );
          }
          const otherAdmins = await tx
            .select({ id: sysUsers.id })
            .from(sysUsers)
            .where(
              and(
                eq(sysUsers.roleId, adminRole.id),
                eq(sysUsers.status, 1),
                ne(sysUsers.id, params.id),
              ),
            );
          if (otherAdmins.length === 0) {
            throw new ForbiddenException(
              "At least one active administrator account must remain",
            );
          }
        }

        updateData.roleId = nextRoleId;
      }
    }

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

    const clearPendingSetup = twoFactorChanged && nextTwoFactorEnabled === 0;
    const shouldRevokeForTwoFactor =
      twoFactorChanged && (!actor || actor.userId !== params.id);

    if (params.status === 0 || roleChanged || shouldRevokeForTwoFactor) {
      return {
        revokedOnlineSessions: await revokeUserSessionsTx(tx, [params.id]),
        replacedOnlineIds: [] as number[],
        keepOnlineId: null as number | null,
        enforceSingleSessionEvict: false,
        shouldClearPendingTwoFactorSetup: clearPendingSetup,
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
        if (!keptOnlineRow) {
          // No active online session exists to keep: revoke all auth_sessions so DB aligns with Redis
          await tx
            .delete(authSessions)
            .where(eq(authSessions.userId, linkedAuthUser.id));
        } else {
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
      }

      const evictIds = toEvict.map((item) => item.id);
      if (evictIds.length > 0) {
        await tx
          .delete(sysOnlineUsers)
          .where(inArray(sysOnlineUsers.id, evictIds));
      }

      return {
        revokedOnlineSessions: [] as RevokedOnlineSession[],
        replacedOnlineIds: evictIds,
        keepOnlineId: keptOnlineRow?.id ?? null,
        enforceSingleSessionEvict: true,
        shouldClearPendingTwoFactorSetup: clearPendingSetup,
      };
    }

    return {
      revokedOnlineSessions: [] as RevokedOnlineSession[],
      replacedOnlineIds: [] as number[],
      keepOnlineId: null as number | null,
      enforceSingleSessionEvict: false,
      shouldClearPendingTwoFactorSetup: clearPendingSetup,
    };
  });

  if (shouldClearPendingTwoFactorSetup) {
    try {
      const client = await getRedisClient();
      await client.del(`2fa:setup:${params.id}`);
    } catch {
      /* best-effort cleanup */
    }
  }

  if (revokedOnlineSessions.length > 0) {
    await clearRevokedOnlineCredentials(revokedOnlineSessions);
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
  const revokedOnlineSessions = await db.transaction(async (tx) => {
    await assertCanManageUser(actor, id, "delete", tx);

    const onlineSessions = await revokeUserSessionsTx(tx, [id]);
    await deleteLinkedAuthRecordsTx(tx, [id]);
    await tx.delete(sysUsers).where(eq(sysUsers.id, id));
    return onlineSessions;
  });

  await clearRevokedOnlineCredentials(revokedOnlineSessions);
}

export async function batchDeleteUser(ids: number[], actor: AuthenticatedUser) {
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length === 0) return;

  const db = await getDb();
  const revokedOnlineSessions = await db.transaction(async (tx) => {
    for (const id of uniqueIds) {
      await assertCanManageUser(actor, id, "delete", tx);
    }

    const onlineSessions = await revokeUserSessionsTx(tx, uniqueIds);
    await deleteLinkedAuthRecordsTx(tx, uniqueIds);
    await tx.delete(sysUsers).where(inArray(sysUsers.id, uniqueIds));
    return onlineSessions;
  });

  await clearRevokedOnlineCredentials(revokedOnlineSessions);
}
