import { ApiException } from "../common/exception";
import { BIZ_CODE } from "@hono-elplus-admin/shared";
import { eq, like, and, count, asc, desc, inArray, type SQL } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { getDb } from "@hono-elplus-admin/db";
import { sysUsers, sysUserRoles, sysRoles } from "@hono-elplus-admin/db/schema";
import { resolveSort } from "./list-sort";

export async function listUsers(params: {
  username?: string;
  status?: number;
  email?: string | null;
  pageNum: number;
  pageSize: number;
  sortBy?: string;
  sortOrder?: string;
}) {
  const db = await getDb();
  const { pageNum, pageSize } = params;

  const conditions: SQL[] = [];
  if (params.username) conditions.push(like(sysUsers.username, `%${params.username}%`));
  if (params.status !== undefined && params.status !== null)
    conditions.push(eq(sysUsers.status, params.status));
  if (params.email) conditions.push(like(sysUsers.email, `%${params.email}%`));

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ count: total }] = await db.select({ count: count() }).from(sysUsers).where(whereClause);

  const offset = (pageNum - 1) * pageSize;
  const sort = resolveSort(params.sortBy, params.sortOrder, ["createTime"], "id");
  const users = await db
    .select({
      id: sysUsers.id,
      username: sysUsers.username,
      email: sysUsers.email,
      status: sysUsers.status,
      remark: sysUsers.remark,
      createTime: sysUsers.createdAt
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
        : [sort.direction === "asc" ? asc(sysUsers.id) : desc(sysUsers.id)])
    )
    .limit(pageSize)
    .offset(offset);

  // 为每个用户查询角色
  const userIds = users.map(u => u.id);
  const userRoles =
    userIds.length > 0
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
    email: u.email || "",
    status: u.status ?? 1,
    roleIds: rolesByUser[u.id]?.ids || [],
    roles: rolesByUser[u.id]?.codes || [],
    remark: u.remark || "",
    createTime: u.createTime ? new Date(u.createTime).getTime() : Date.now()
  }));

  return { list, total, pageSize, currentPage: pageNum };
}

export async function assertNotSystemAdminTarget(userId: number): Promise<void> {
  const db = await getDb();
  const [row] = await db
    .select({ id: sysRoles.id })
    .from(sysUserRoles)
    .innerJoin(sysRoles, eq(sysUserRoles.roleId, sysRoles.id))
    .where(and(eq(sysUserRoles.userId, userId), eq(sysRoles.code, "admin")))
    .limit(1);
  if (row) throw new ApiException(BIZ_CODE.USER_PROTECTED, 403);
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

  // 检查用户名是否已存在
  const [existing] = await db
    .select({ id: sysUsers.id })
    .from(sysUsers)
    .where(eq(sysUsers.username, params.username))
    .limit(1);
  if (existing) {
    throw new ApiException(BIZ_CODE.USER_EXISTS, 400);
  }

  const hashedPassword = await bcrypt.hash(params.password, 10);

  const userId = await db.transaction(async tx => {
    const [result] = await tx.insert(sysUsers).values({
      username: params.username,
      password: hashedPassword,
      email: params.email || null,
      status: params.status ?? 1,
      remark: params.remark || null
    } as typeof sysUsers.$inferInsert);

    const id = Number(result.insertId);

    // 分配角色
    if (params.roleIds && params.roleIds.length > 0) {
      await tx
        .insert(sysUserRoles)
        .values([...new Set(params.roleIds)].map(roleId => ({ userId: id, roleId })));
    }

    return id;
  });

  return { id: userId };
}

export async function updateUser(params: {
  id: number;
  username?: string;
  email?: string;
  status?: number;
  roleIds?: number[];
  remark?: string;
}) {
  const db = await getDb();

  const [existing] = await db
    .select({ id: sysUsers.id })
    .from(sysUsers)
    .where(eq(sysUsers.id, params.id))
    .limit(1);
  if (!existing) {
    throw new ApiException(BIZ_CODE.USER_NOT_FOUND, 404);
  }

  if (params.username !== undefined) {
    const [sameUsername] = await db
      .select({ id: sysUsers.id })
      .from(sysUsers)
      .where(eq(sysUsers.username, params.username))
      .limit(1);
    if (sameUsername && sameUsername.id !== params.id) {
      throw new ApiException(BIZ_CODE.USER_EXISTS, 400);
    }
  }

  const updateData: Record<string, any> = {};
  if (params.username !== undefined) updateData.username = params.username;
  if (params.email !== undefined) updateData.email = params.email;
  if (params.status !== undefined) updateData.status = params.status;
  if (params.remark !== undefined) updateData.remark = params.remark;

  await db.transaction(async tx => {
    if (Object.keys(updateData).length > 0) {
      updateData.updatedAt = new Date();
      await tx
        .update(sysUsers)
        .set(updateData as Partial<typeof sysUsers.$inferInsert>)
        .where(eq(sysUsers.id, params.id));
    }
    if (params.roleIds !== undefined) {
      await tx.delete(sysUserRoles).where(eq(sysUserRoles.userId, params.id));
      const roleIds = [...new Set(params.roleIds)];
      if (roleIds.length > 0) {
        await tx
          .insert(sysUserRoles)
          .values(roleIds.map(roleId => ({ userId: params.id, roleId })));
      }
    }
  });
}

export async function deleteUser(id: number) {
  const db = await getDb();

  const [existing] = await db
    .select({ id: sysUsers.id })
    .from(sysUsers)
    .where(eq(sysUsers.id, id))
    .limit(1);
  if (!existing) {
    throw new ApiException(BIZ_CODE.USER_NOT_FOUND, 404);
  }

  await db.delete(sysUsers).where(eq(sysUsers.id, id));
}

export async function batchDeleteUser(ids: number[]) {
  if (ids.length === 0) return;
  const db = await getDb();
  await db.delete(sysUsers).where(inArray(sysUsers.id, ids));
}
