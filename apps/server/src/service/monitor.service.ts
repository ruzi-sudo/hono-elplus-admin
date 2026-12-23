import {
  eq,
  like,
  and,
  count,
  asc,
  desc,
  gte,
  lte,
  inArray,
  type SQL,
} from "drizzle-orm";
import { NotFoundException } from "../common/exception";
import { buildPagination, toIsoTimestamp } from "../common/schemas";
import { getDb } from "../db";
import {
  authSessions,
  authUsers,
  sysLoginLogs,
  sysOnlineUsers,
  sysSystemLogDetails,
  sysSystemLogs,
} from "../db/schema";
import type { AuthenticatedUser } from "../middlewares/auth";
import { isSystemAdmin } from "../middlewares/rbac";
import {
  redactHeaders,
  redactSensitiveFields,
} from "../middlewares/systemLog";
import {
  getOnlineUserIdByAccessToken,
  getUserCredentialByOnlineUserId,
  removeUserCredentialByOnlineUserId,
} from "@hono-elplus-admin/redis";
import { parseSort } from "./list-sort";
import { assertCanManageUser } from "./user.service";

export async function listOnlineUsers(params: {
  username?: string;
  page: number;
  limit: number;
  sort?: string;
}) {
  const db = await getDb();
  const { page, limit } = params;

  const whereClause = params.username
    ? like(sysOnlineUsers.username, `%${params.username}%`)
    : undefined;

  const [{ count: total }] = await db
    .select({ count: count() })
    .from(sysOnlineUsers)
    .where(whereClause);

  const offset = (page - 1) * limit;
  const sort = parseSort(params.sort, ["loginTime"], "loginTime");
  const rows = await db
    .select()
    .from(sysOnlineUsers)
    .where(whereClause)
    .orderBy(
      sort.direction === "asc"
        ? asc(sysOnlineUsers.loginTime)
        : desc(sysOnlineUsers.loginTime),
      sort.direction === "asc" ? asc(sysOnlineUsers.id) : desc(sysOnlineUsers.id),
    )
    .limit(limit)
    .offset(offset);

  const items = rows.map((r) => ({
    id: r.id,
    userId: r.userId ?? 0,
    username: r.username,
    ip: r.ip || "",
    address: r.address || "",
    system: r.system || "",
    browser: r.browser || "",
    loginTime: toIsoTimestamp(r.loginTime),
  }));

  return { items, pagination: buildPagination(page, limit, total) };
}

export async function listLoginLogs(params: {
  username?: string;
  status?: number;
  startTime?: string;
  endTime?: string;
  page: number;
  limit: number;
  sort?: string;
}) {
  const db = await getDb();
  const { page, limit } = params;

  const conditions: SQL[] = [];
  if (params.username) {
    conditions.push(like(sysLoginLogs.username, `%${params.username}%`));
  }
  if (params.status !== undefined && params.status !== null) {
    conditions.push(eq(sysLoginLogs.status, params.status));
  }
  if (params.startTime) {
    conditions.push(gte(sysLoginLogs.loginTime, new Date(params.startTime)));
  }
  if (params.endTime) {
    conditions.push(lte(sysLoginLogs.loginTime, new Date(params.endTime)));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ count: total }] = await db
    .select({ count: count() })
    .from(sysLoginLogs)
    .where(whereClause);

  const offset = (page - 1) * limit;
  const sort = parseSort(params.sort, ["loginTime"], "loginTime");
  const rows = await db
    .select()
    .from(sysLoginLogs)
    .where(whereClause)
    .orderBy(
      sort.direction === "asc"
        ? asc(sysLoginLogs.loginTime)
        : desc(sysLoginLogs.loginTime),
      sort.direction === "asc" ? asc(sysLoginLogs.id) : desc(sysLoginLogs.id),
    )
    .limit(limit)
    .offset(offset);

  const items = rows.map((r) => ({
    id: r.id,
    userId: r.userId ?? 0,
    username: r.username,
    ip: r.ip || "",
    address: r.address || "",
    system: r.system || "",
    browser: r.browser || "",
    status: r.status ?? 1,
    behavior: r.status === 1 ? "Account login" : "Login failed",
    loginTime: toIsoTimestamp(r.loginTime),
  }));

  return { items, pagination: buildPagination(page, limit, total) };
}

export async function listSystemLogs(params: {
  module?: string;
  startTime?: string;
  endTime?: string;
  page: number;
  limit: number;
  sort?: string;
}) {
  const db = await getDb();
  const { page, limit } = params;

  const conditions: SQL[] = [];
  if (params.module) {
    conditions.push(like(sysSystemLogs.module, `%${params.module}%`));
  }
  if (params.startTime) {
    conditions.push(gte(sysSystemLogs.createdAt, new Date(params.startTime)));
  }
  if (params.endTime) {
    conditions.push(lte(sysSystemLogs.createdAt, new Date(params.endTime)));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ count: total }] = await db
    .select({ count: count() })
    .from(sysSystemLogs)
    .where(whereClause);

  const offset = (page - 1) * limit;
  const sort = parseSort(params.sort, ["requestTime"], "requestTime");
  const rows = await db
    .select()
    .from(sysSystemLogs)
    .where(whereClause)
    .orderBy(
      sort.direction === "asc"
        ? asc(sysSystemLogs.createdAt)
        : desc(sysSystemLogs.createdAt),
      sort.direction === "asc" ? asc(sysSystemLogs.id) : desc(sysSystemLogs.id),
    )
    .limit(limit)
    .offset(offset);

  const items = rows.map((r) => ({
    id: r.id,
    userId: r.userId ?? 0,
    username: r.username || "",
    level: r.status !== null ? (r.status === 1 ? 1 : r.status === 0 ? 3 : 1) : 1,
    module: r.module || "",
    url: r.requestUrl || "",
    method: (r.requestMethod || "GET").toUpperCase(),
    ip: r.ip || "",
    address: r.address || "",
    system: r.system || "",
    browser: r.browser || "",
    takesTime: r.takesTime ?? 0,
    requestTime: toIsoTimestamp(r.createdAt),
  }));

  return { items, pagination: buildPagination(page, limit, total) };
}

export async function forceOffline(id: number, actor?: AuthenticatedUser) {
  const db = await getDb();
  const [onlineUser] = await db
    .select({ id: sysOnlineUsers.id, userId: sysOnlineUsers.userId })
    .from(sysOnlineUsers)
    .where(eq(sysOnlineUsers.id, id))
    .limit(1);

  if (!onlineUser) {
    throw new NotFoundException("Online user session not found");
  }

  if (
    actor &&
    !isSystemAdmin(actor) &&
    onlineUser.userId &&
    onlineUser.userId !== actor.userId
  ) {
    await assertCanManageUser(actor, onlineUser.userId, "update");
  }

  const credential = await getUserCredentialByOnlineUserId(id);

  await db.transaction(async (tx) => {
    if (credential?.accessToken) {
      await tx
        .delete(authSessions)
        .where(eq(authSessions.token, credential.accessToken));
    }
    await tx.delete(sysOnlineUsers).where(eq(sysOnlineUsers.id, id));
  });

  await removeUserCredentialByOnlineUserId(id);
}

export async function logoutCurrentSession(token: string) {
  if (!token) return;
  const onlineUserId = await getOnlineUserIdByAccessToken(token);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.delete(authSessions).where(eq(authSessions.token, token));
    if (onlineUserId) {
      await tx
        .delete(sysOnlineUsers)
        .where(eq(sysOnlineUsers.id, onlineUserId));
    }
  });
  if (onlineUserId) {
    await removeUserCredentialByOnlineUserId(onlineUserId);
  }
}

export async function forceOfflineByUsername(username: string) {
  const db = await getDb();
  const onlineUsers = await db
    .select({ id: sysOnlineUsers.id, userId: sysOnlineUsers.userId })
    .from(sysOnlineUsers)
    .where(eq(sysOnlineUsers.username, username));

  const userIds = [
    ...new Set(
      onlineUsers
        .map((user) => user.userId)
        .filter((uid): uid is number => typeof uid === "number" && uid > 0),
    ),
  ];

  await db.transaction(async (tx) => {
    if (userIds.length > 0) {
      const linked = await tx
        .select({ id: authUsers.id })
        .from(authUsers)
        .where(inArray(authUsers.legacyUserId, userIds));
      const authUserIds = linked.map((row) => row.id);
      if (authUserIds.length > 0) {
        await tx
          .delete(authSessions)
          .where(inArray(authSessions.userId, authUserIds));
      }
    }
    await tx
      .delete(sysOnlineUsers)
      .where(eq(sysOnlineUsers.username, username));
  });

  for (const user of onlineUsers) {
    await removeUserCredentialByOnlineUserId(user.id);
  }
}

export async function forceOfflineByUserId(userId: number) {
  const db = await getDb();
  const onlineUsers = await db
    .select({ id: sysOnlineUsers.id })
    .from(sysOnlineUsers)
    .where(eq(sysOnlineUsers.userId, userId));

  await db.transaction(async (tx) => {
    const linked = await tx
      .select({ id: authUsers.id })
      .from(authUsers)
      .where(eq(authUsers.legacyUserId, userId));
    const authUserIds = linked.map((row) => row.id);
    if (authUserIds.length > 0) {
      await tx
        .delete(authSessions)
        .where(inArray(authSessions.userId, authUserIds));
    }
    await tx.delete(sysOnlineUsers).where(eq(sysOnlineUsers.userId, userId));
  });

  for (const user of onlineUsers) {
    await removeUserCredentialByOnlineUserId(user.id);
  }
}

export async function deleteSystemLogs(ids: number[]) {
  const db = await getDb();
  if (ids.length === 0) return;
  await db.transaction(async (tx) => {
    await tx
      .delete(sysSystemLogDetails)
      .where(inArray(sysSystemLogDetails.logId, ids));
    await tx.delete(sysSystemLogs).where(inArray(sysSystemLogs.id, ids));
  });
}

export async function clearSystemLogs() {
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.delete(sysSystemLogDetails);
    await tx.delete(sysSystemLogs);
  });
}

export async function deleteLoginLogs(ids: number[]) {
  const db = await getDb();
  if (ids.length === 0) return;
  await db.delete(sysLoginLogs).where(inArray(sysLoginLogs.id, ids));
}

export async function clearLoginLogs() {
  const db = await getDb();
  await db.delete(sysLoginLogs);
}

function parseJsonSafe(raw: string | null | undefined): unknown {
  if (!raw) return null;
  try {
    return redactSensitiveFields(JSON.parse(raw));
  } catch {
    return raw;
  }
}

export async function getSystemLogDetail(id: number) {
  const db = await getDb();
  const [log] = await db
    .select()
    .from(sysSystemLogs)
    .where(eq(sysSystemLogs.id, id))
    .limit(1);

  if (!log) {
    throw new NotFoundException("System log not found");
  }

  const [detail] = await db
    .select()
    .from(sysSystemLogDetails)
    .where(eq(sysSystemLogDetails.logId, id))
    .limit(1);

  let reqHeaders: Record<string, string> = {};
  let resHeaders: Record<string, string> = {};
  let resBody: unknown = null;

  if (detail) {
    try {
      reqHeaders = redactHeaders(
        JSON.parse(detail.requestHeaders || "{}") as Record<string, string>,
      );
    } catch {
      reqHeaders = {};
    }
    try {
      resHeaders = redactHeaders(
        JSON.parse(detail.responseHeaders || "{}") as Record<string, string>,
      );
    } catch {
      resHeaders = {};
    }
    resBody = parseJsonSafe(detail.responseBody);
  }

  return {
    id: log.id,
    userId: log.userId ?? 0,
    username: log.username || "",
    level:
      log.status !== null ? (log.status === 1 ? 1 : log.status === 0 ? 3 : 1) : 1,
    module: log.module || "",
    url: log.requestUrl || "",
    method: (log.requestMethod || "GET").toUpperCase(),
    ip: log.ip || "",
    address: log.address || "",
    system: log.system || "",
    browser: log.browser || "",
    takesTime: log.takesTime ?? 0,
    responseHeaders: resHeaders,
    responseBody: resBody,
    requestHeaders: reqHeaders,
    requestBody: parseJsonSafe(detail?.requestBody ?? log.requestParams),
    traceId: detail?.traceId || `trace-${log.id}`,
    requestTime: toIsoTimestamp(log.createdAt),
  };
}
