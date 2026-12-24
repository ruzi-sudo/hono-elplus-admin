import {
  eq,
  like,
  and,
  or,
  count,
  asc,
  desc,
  gt,
  gte,
  lte,
  inArray,
  type SQL,
} from "drizzle-orm";
import { ForbiddenException, NotFoundException } from "../common/exception";
import { buildPagination, toIsoTimestamp } from "../common/schemas";
import { getDb } from "../db";
import {
  authSessions,
  authUsers,
  sysLoginLogs,
  sysOnlineUsers,
  sysSystemLogDetails,
  sysSystemLogs,
  sysUsers,
} from "../db/schema";
import type { AuthenticatedUser } from "../middlewares/auth";
import { assertSystemAdmin, isSystemAdmin } from "../middlewares/rbac";
import {
  redactHeaders,
  redactSensitiveFields,
} from "../middlewares/systemLog";
import {
  getActiveOnlineUserIds,
  getOnlineSessionStates,
  getOnlineUserIdByAccessToken,
  getUserCredentialByOnlineUserId,
  getUserOnlineUserIds,
  removeUserCredentialByOnlineUserId,
} from "@hono-elplus-admin/redis";
import { parseSort } from "./list-sort";
import { selectStaleOnlineUserIds } from "./online-session";
import {
  assertCanManageUser,
  buildNonAdminVisibleUserCondition,
} from "./user.service";

export async function pruneExpiredOnlineUsers(): Promise<{
  removedOnlineUsers: number;
}> {
  const db = await getDb();
  const now = new Date();

  const rows = await db
    .select({
      id: sysOnlineUsers.id,
      userId: sysOnlineUsers.userId,
      sessionId: sysOnlineUsers.sessionId,
    })
    .from(sysOnlineUsers);

  let removedOnlineUsers = 0;

  if (rows.length > 0) {
    const activeRedisIds = await getActiveOnlineUserIds(
      rows.map((row) => row.id),
    );
    let activeSessionIds = new Set<string>();
    let activeUserIds = new Set<number>();

    if (activeRedisIds === null) {
      const validSessions = await db
        .select({
          sessionId: authSessions.id,
          legacyUserId: authUsers.legacyUserId,
        })
        .from(authSessions)
        .innerJoin(authUsers, eq(authSessions.userId, authUsers.id))
        .where(gt(authSessions.expiresAt, now));
      activeSessionIds = new Set(validSessions.map((item) => item.sessionId));
      activeUserIds = new Set(validSessions.map((item) => item.legacyUserId));
    }

    const staleIds = selectStaleOnlineUserIds(rows, activeRedisIds, {
      sessionIds: activeSessionIds,
      userIds: activeUserIds,
    });
    if (staleIds.length > 0) {
      await db
        .delete(sysOnlineUsers)
        .where(inArray(sysOnlineUsers.id, staleIds));
      removedOnlineUsers = staleIds.length;
    }
  }

  await db
    .delete(authSessions)
    .where(lte(authSessions.expiresAt, now))
    .catch(() => {});

  return { removedOnlineUsers };
}

export async function listOnlineUsers(
  params: {
    username?: string;
    page: number;
    limit: number;
    sort?: string;
  },
  actor?: AuthenticatedUser,
) {
  await pruneExpiredOnlineUsers().catch(() => {});
  const db = await getDb();
  const { page, limit } = params;
  const restrictScope = Boolean(actor && !isSystemAdmin(actor));

  const conditions: SQL[] = [];
  if (params.username) {
    conditions.push(like(sysOnlineUsers.username, `%${params.username}%`));
  }
  if (restrictScope && actor) {
    conditions.push(await buildNonAdminVisibleUserCondition(db, actor));
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ count: total }] = restrictScope
    ? await db
        .select({ count: count() })
        .from(sysOnlineUsers)
        .innerJoin(sysUsers, eq(sysOnlineUsers.userId, sysUsers.id))
        .where(whereClause)
    : await db
        .select({ count: count() })
        .from(sysOnlineUsers)
        .where(whereClause);

  const offset = (page - 1) * limit;
  const sort = parseSort(params.sort, ["loginTime"], "loginTime");
  const orderByClauses = [
    sort.direction === "asc"
      ? asc(sysOnlineUsers.loginTime)
      : desc(sysOnlineUsers.loginTime),
    sort.direction === "asc" ? asc(sysOnlineUsers.id) : desc(sysOnlineUsers.id),
  ];

  const rows = restrictScope
    ? await db
        .select({
          id: sysOnlineUsers.id,
          userId: sysOnlineUsers.userId,
          username: sysOnlineUsers.username,
          ip: sysOnlineUsers.ip,
          address: sysOnlineUsers.address,
          system: sysOnlineUsers.system,
          browser: sysOnlineUsers.browser,
          loginTime: sysOnlineUsers.loginTime,
        })
        .from(sysOnlineUsers)
        .innerJoin(sysUsers, eq(sysOnlineUsers.userId, sysUsers.id))
        .where(whereClause)
        .orderBy(...orderByClauses)
        .limit(limit)
        .offset(offset)
    : await db
        .select({
          id: sysOnlineUsers.id,
          userId: sysOnlineUsers.userId,
          username: sysOnlineUsers.username,
          ip: sysOnlineUsers.ip,
          address: sysOnlineUsers.address,
          system: sysOnlineUsers.system,
          browser: sysOnlineUsers.browser,
          loginTime: sysOnlineUsers.loginTime,
        })
        .from(sysOnlineUsers)
        .where(whereClause)
        .orderBy(...orderByClauses)
        .limit(limit)
        .offset(offset);

  const sessionStates = await getOnlineSessionStates(
    rows.map((r) => r.id),
  );

  const items = rows.map((r) => ({
    id: r.id,
    userId: r.userId ?? 0,
    username: r.username,
    ip: r.ip || "",
    address: r.address || "",
    system: r.system || "",
    browser: r.browser || "",
    loginTime: toIsoTimestamp(r.loginTime),
    sessionState: sessionStates?.get(r.id) ?? ("active" as const),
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
    .select({
      id: sysOnlineUsers.id,
      userId: sysOnlineUsers.userId,
      sessionId: sysOnlineUsers.sessionId,
    })
    .from(sysOnlineUsers)
    .where(eq(sysOnlineUsers.id, id))
    .limit(1);

  if (!onlineUser) {
    throw new NotFoundException("Online user session not found");
  }

  if (actor && !isSystemAdmin(actor)) {
    if (!onlineUser.userId) {
      throw new ForbiddenException(
        "Only administrators can terminate sessions without an associated user",
      );
    }
    if (onlineUser.userId !== actor.userId) {
      await assertCanManageUser(actor, onlineUser.userId, "update");
    }
  }

  const credential = await getUserCredentialByOnlineUserId(id);

  await db.transaction(async (tx) => {
    const sessionConditions: SQL[] = [];
    if (onlineUser.sessionId) {
      sessionConditions.push(eq(authSessions.id, onlineUser.sessionId));
    }
    if (credential?.accessToken) {
      sessionConditions.push(eq(authSessions.token, credential.accessToken));
    }
    if (sessionConditions.length === 1) {
      await tx.delete(authSessions).where(sessionConditions[0]);
    } else if (sessionConditions.length > 1) {
      await tx.delete(authSessions).where(or(...sessionConditions));
    }
    await tx.delete(sysOnlineUsers).where(eq(sysOnlineUsers.id, id));
  });

  await removeUserCredentialByOnlineUserId(id, {
    reason: "forced_offline",
    userId: onlineUser.userId ?? undefined,
  });
}

export async function logoutCurrentSession(
  token: string,
  context?: { userId?: number; sessionId?: string },
) {
  const sessionId = context?.sessionId;
  if (!token && !sessionId) return;

  const redisOnlineUserId = token
    ? await getOnlineUserIdByAccessToken(token)
    : null;
  const db = await getDb();

  const matchedOnlineIds = await db.transaction(async (tx) => {
    const sessionConditions: SQL[] = [];
    if (token) sessionConditions.push(eq(authSessions.token, token));
    if (sessionId) sessionConditions.push(eq(authSessions.id, sessionId));
    if (sessionConditions.length === 1) {
      await tx.delete(authSessions).where(sessionConditions[0]);
    } else if (sessionConditions.length > 1) {
      await tx.delete(authSessions).where(or(...sessionConditions));
    }

    const onlineConditions: SQL[] = [];
    if (redisOnlineUserId) {
      onlineConditions.push(eq(sysOnlineUsers.id, redisOnlineUserId));
    }
    if (sessionId) {
      onlineConditions.push(eq(sysOnlineUsers.sessionId, sessionId));
    }

    let rows: Array<{ id: number }> = [];
    if (onlineConditions.length === 1) {
      rows = await tx
        .select({ id: sysOnlineUsers.id })
        .from(sysOnlineUsers)
        .where(onlineConditions[0]);
      await tx.delete(sysOnlineUsers).where(onlineConditions[0]);
    } else if (onlineConditions.length > 1) {
      const condition = or(...onlineConditions);
      rows = await tx
        .select({ id: sysOnlineUsers.id })
        .from(sysOnlineUsers)
        .where(condition);
      await tx.delete(sysOnlineUsers).where(condition);
    }

    const ids = new Set<number>(rows.map((row) => row.id));
    if (redisOnlineUserId) ids.add(redisOnlineUserId);
    return [...ids];
  });

  if (matchedOnlineIds.length > 0) {
    await Promise.all(
      matchedOnlineIds.map((onlineUserId) =>
        removeUserCredentialByOnlineUserId(onlineUserId, {
          userId: context?.userId,
        }),
      ),
    );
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

  const redisOnlineLists = await Promise.all(
    userIds.map(async (uid) => ({
      uid,
      ids: await getUserOnlineUserIds(uid),
    })),
  );
  const userIdByOnlineId = new Map<number, number | undefined>();
  for (const user of onlineUsers) {
    userIdByOnlineId.set(user.id, user.userId ?? undefined);
  }
  for (const { uid, ids } of redisOnlineLists) {
    for (const id of ids) {
      if (!userIdByOnlineId.has(id)) {
        userIdByOnlineId.set(id, uid);
      }
    }
  }
  await Promise.all(
    [...userIdByOnlineId.entries()].map(([onlineId, uid]) =>
      removeUserCredentialByOnlineUserId(
        onlineId,
        uid ? { userId: uid } : undefined,
      ),
    ),
  );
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

  const redisOnlineIds = await getUserOnlineUserIds(userId);
  const allOnlineIds = [
    ...new Set([...onlineUsers.map((user) => user.id), ...redisOnlineIds]),
  ];
  await Promise.all(
    allOnlineIds.map((onlineId) =>
      removeUserCredentialByOnlineUserId(onlineId, { userId }),
    ),
  );
}

export async function deleteSystemLogs(ids: number[], actor?: AuthenticatedUser) {
  if (actor) {
    assertSystemAdmin(actor);
  }
  const db = await getDb();
  if (ids.length === 0) return;
  await db.transaction(async (tx) => {
    await tx
      .delete(sysSystemLogDetails)
      .where(inArray(sysSystemLogDetails.logId, ids));
    await tx.delete(sysSystemLogs).where(inArray(sysSystemLogs.id, ids));
  });
}

export async function clearSystemLogs(actor?: AuthenticatedUser) {
  if (actor) {
    assertSystemAdmin(actor);
  }
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.delete(sysSystemLogDetails);
    await tx.delete(sysSystemLogs);
  });
}

export async function deleteLoginLogs(ids: number[], actor?: AuthenticatedUser) {
  if (actor) {
    assertSystemAdmin(actor);
  }
  const db = await getDb();
  if (ids.length === 0) return;
  await db.delete(sysLoginLogs).where(inArray(sysLoginLogs.id, ids));
}

export async function clearLoginLogs(actor?: AuthenticatedUser) {
  if (actor) {
    assertSystemAdmin(actor);
  }
  const db = await getDb();
  await db.delete(sysLoginLogs);
}

export function assertCanInspectSystemLog(
  logUserId: number | null | undefined,
  actor?: AuthenticatedUser,
): void {
  if (!actor || isSystemAdmin(actor)) return;
  if (!logUserId || logUserId !== actor.userId) {
    throw new ForbiddenException(
      "Only administrators can view other users' system log details",
    );
  }
}

function parseJsonSafe(raw: string | null | undefined): unknown {
  if (!raw) return null;
  try {
    return redactSensitiveFields(JSON.parse(raw));
  } catch {
    return raw;
  }
}

export async function getSystemLogDetail(
  id: number,
  actor?: AuthenticatedUser,
) {
  const db = await getDb();
  const [log] = await db
    .select()
    .from(sysSystemLogs)
    .where(eq(sysSystemLogs.id, id))
    .limit(1);

  if (!log) {
    throw new NotFoundException("System log not found");
  }

  assertCanInspectSystemLog(log.userId, actor);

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
