import { eq, like, and, count, asc, desc, inArray } from 'drizzle-orm';
import bcrypt from 'bcryptjs';
import { getDb } from '../db';
import {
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
} from '../db/schema';
import { ForbiddenException } from '../common/exception';
import type { AuthenticatedUser } from '../middlewares/auth';
import { isSystemAdmin } from '../middlewares/rbac';
import { removeUserCredentialByOnlineUserId } from '@hono-elplus-admin/redis';
import { resolveSort } from './list-sort';
import {
  evaluateUserManagementGuard,
  type UserManagementAction,
} from './user-guard';

async function loadUserEffectivePermissionIds(
  db: any,
  userId: number,
  options: { includeDisabledRoles?: boolean } = {},
) {
  const roleCondition = options.includeDisabledRoles
    ? eq(sysUserRoles.userId, userId)
    : and(eq(sysUserRoles.userId, userId), eq(sysRoles.status, 1));
  const pageCondition = options.includeDisabledRoles
    ? and(eq(sysUserRoles.userId, userId), eq(sysPages.status, 1))
    : and(
        eq(sysUserRoles.userId, userId),
        eq(sysRoles.status, 1),
        eq(sysPages.status, 1),
      );
  const apiCondition = options.includeDisabledRoles
    ? and(eq(sysUserRoles.userId, userId), eq(sysApiPermissions.status, 1))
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
    throw { code: 10003, message: '用户不存在', status: 404 };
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

async function revokeUserSessionsTx(tx: any, userIds: number[]): Promise<number[]> {
  if (userIds.length === 0) return [];

  const linkedAuthUsers = await tx
    .select({ id: authUsers.id })
    .from(authUsers)
    .where(inArray(authUsers.legacyUserId, userIds));
  const authUserIds = linkedAuthUsers.map((row: { id: string }) => row.id);
  if (authUserIds.length > 0) {
    await tx.delete(authSessions).where(inArray(authSessions.userId, authUserIds));
  }

  const onlineUsers = await tx
    .select({ id: sysOnlineUsers.id })
    .from(sysOnlineUsers)
    .where(inArray(sysOnlineUsers.userId, userIds));
  await tx.delete(sysOnlineUsers).where(inArray(sysOnlineUsers.userId, userIds));
  return onlineUsers.map((row: { id: number }) => row.id);
}

export async function listUsers(params: {
  username?: string;
  status?: number;
  email?: string;
  pageNum: number;
  pageSize: number;
  sortBy?: string;
  sortOrder?: string;
}) {
  const db = await getDb();
  const { pageNum, pageSize } = params;

  const conditions = [];
  if (params.username) conditions.push(like(sysUsers.username, `%${params.username}%`));
  if (params.status !== undefined && params.status !== null) conditions.push(eq(sysUsers.status, params.status));
  if (params.email) conditions.push(like(sysUsers.email, `%${params.email}%`));

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ count: total }] = await db
    .select({ count: count() })
    .from(sysUsers)
    .where(whereClause);

  const offset = (pageNum - 1) * pageSize;
  const sort = resolveSort(params.sortBy, params.sortOrder, ["createTime"], "id");
  const users = await db
    .select({
      id: sysUsers.id,
      username: sysUsers.username,
      email: sysUsers.email,
      status: sysUsers.status,
      remark: sysUsers.remark,
      createTime: sysUsers.createdAt,
    })
    .from(sysUsers)
    .where(whereClause)
    .orderBy(
      sort.field === "id"
        ? desc(sysUsers.id)
        : sort.direction === 'asc'
          ? asc(sysUsers.createdAt)
          : desc(sysUsers.createdAt),
      ...(sort.field === "id"
        ? []
        : [sort.direction === 'asc' ? asc(sysUsers.id) : desc(sysUsers.id)]),
    )
    .limit(pageSize)
    .offset(offset);

  // 为每个用户查询角色
  const userIds = users.map(u => u.id);
  const userRoles = userIds.length > 0
    ? await db
        .select({ userId: sysUserRoles.userId, code: sysRoles.code, roleId: sysUserRoles.roleId })
        .from(sysUserRoles)
        .innerJoin(sysRoles, eq(sysUserRoles.roleId, sysRoles.id))
        .where(inArray(sysUserRoles.userId, userIds))
    : [];

  const rolesByUser: Record<number, { codes: string[]; ids: number[] }> = {};
  for (const ur of userRoles) {
    if (!rolesByUser[ur.userId]) rolesByUser[ur.userId] = { codes: [], ids: [] };
    rolesByUser[ur.userId].codes.push(ur.code);
    rolesByUser[ur.userId].ids.push(ur.roleId);
  }

  const list = users.map(u => ({
    id: u.id,
    username: u.username,
    email: u.email || '',
    status: u.status ?? 1,
    roleIds: rolesByUser[u.id]?.ids || [],
    roles: rolesByUser[u.id]?.codes || [],
    remark: u.remark || '',
    createTime: u.createTime ? new Date(u.createTime).getTime() : Date.now(),
  }));

  return { list, total, pageSize, currentPage: pageNum };
}

export async function createUser(params: {
  username: string;
  password: string;
  email?: string;
  status?: number;
  roleIds?: number[];
  remark?: string;
}) {
  const db = await getDb();
  const hashedPassword = await bcrypt.hash(params.password, 10);

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: sysUsers.id })
      .from(sysUsers)
      .where(eq(sysUsers.username, params.username))
      .limit(1);
    if (existing) {
      throw { code: 10001, message: '用户名已存在', status: 400 };
    }

    const [result] = await tx.insert(sysUsers).values({
      username: params.username,
      password: hashedPassword,
      email: params.email || null,
      status: params.status ?? 1,
      remark: params.remark || null,
    } as typeof sysUsers.$inferInsert);

    const userId = Number(result.insertId);
    const uniqueRoleIds = [...new Set(params.roleIds ?? [])];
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
    roleIds?: number[];
    remark?: string;
  },
  actor?: AuthenticatedUser,
) {
  const db = await getDb();
  const revokedOnlineIds = await db.transaction(async (tx) => {
    if (actor) {
      await assertCanManageUser(
        actor,
        params.id,
        params.status === 0 ? 'disable' : 'update',
        tx,
      );
    }

    const [existing] = await tx
      .select({ id: sysUsers.id, status: sysUsers.status })
      .from(sysUsers)
      .where(eq(sysUsers.id, params.id))
      .limit(1);
    if (!existing) {
      throw { code: 10003, message: '用户不存在', status: 404 };
    }

    if (params.username !== undefined) {
      const [sameUsername] = await tx
        .select({ id: sysUsers.id })
        .from(sysUsers)
        .where(eq(sysUsers.username, params.username))
        .limit(1);
      if (sameUsername && sameUsername.id !== params.id) {
        throw { code: 10001, message: '用户名已存在', status: 400 };
      }
    }

    const now = new Date();
    const updateData: Record<string, any> = {};
    if (params.username !== undefined) updateData.username = params.username;
    if (params.email !== undefined) updateData.email = params.email;
    if (params.status !== undefined) updateData.status = params.status;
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
      const uniqueRoleIds = [...new Set(params.roleIds)];
      const [adminRole] = await tx
        .select({ id: sysRoles.id })
        .from(sysRoles)
        .where(eq(sysRoles.code, 'admin'))
        .limit(1);
      if (adminRole) {
        const [currentlyHasAdmin] = await tx
          .select({ id: sysUserRoles.id })
          .from(sysUserRoles)
          .where(
            and(
              eq(sysUserRoles.userId, params.id),
              eq(sysUserRoles.roleId, adminRole.id),
            ),
          )
          .limit(1);
        const removingAdmin =
          Boolean(currentlyHasAdmin) && !uniqueRoleIds.includes(adminRole.id);
        if (removingAdmin) {
          if (actor && actor.userId === params.id) {
            throw new ForbiddenException('不能移除当前登录账号的超级管理员角色');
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
            otherAdmins.filter((row) => row.userId !== params.id).length === 0
          ) {
            throw new ForbiddenException('系统至少需要保留一个启用的超级管理员账号');
          }
        }
      }

      await tx.delete(sysUserRoles).where(eq(sysUserRoles.userId, params.id));
      if (uniqueRoleIds.length > 0) {
        await tx
          .insert(sysUserRoles)
          .values(uniqueRoleIds.map((roleId) => ({ userId: params.id, roleId })));
      }
    }

    if (params.status === 0) {
      return revokeUserSessionsTx(tx, [params.id]);
    }
    return [];
  });

  if (revokedOnlineIds.length > 0) {
    await Promise.all(
      revokedOnlineIds.map((onlineUserId) =>
        removeUserCredentialByOnlineUserId(onlineUserId),
      ),
    );
  }
}

export async function deleteUser(id: number, actor: AuthenticatedUser) {
  const db = await getDb();
  const revokedOnlineIds = await db.transaction(async (tx) => {
    await assertCanManageUser(actor, id, 'delete', tx);

    const onlineIds = await revokeUserSessionsTx(tx, [id]);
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
      await assertCanManageUser(actor, id, 'delete', tx);
    }

    const onlineIds = await revokeUserSessionsTx(tx, uniqueIds);
    await tx.delete(sysUserRoles).where(inArray(sysUserRoles.userId, uniqueIds));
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
