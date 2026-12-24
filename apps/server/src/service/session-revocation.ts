import { inArray } from "drizzle-orm";
import {
  getUserOnlineUserIds,
  removeUserCredentialByOnlineUserId,
} from "@hono-elplus-admin/redis";
import { authSessions, authUsers, sysOnlineUsers } from "../db/schema";

export interface RevokedOnlineSession {
  id: number | null;
  userId: number;
}

export async function revokeUserSessionsTx(
  tx: any,
  userIds: number[],
): Promise<RevokedOnlineSession[]> {
  const uniqueUserIds = [...new Set(userIds)];
  if (uniqueUserIds.length === 0) return [];

  const linkedAuthUsers = await tx
    .select({ id: authUsers.id })
    .from(authUsers)
    .where(inArray(authUsers.legacyUserId, uniqueUserIds));
  const authUserIds = linkedAuthUsers.map((row: { id: string }) => row.id);
  if (authUserIds.length > 0) {
    await tx
      .delete(authSessions)
      .where(inArray(authSessions.userId, authUserIds));
  }

  const onlineUsers = await tx
    .select({ id: sysOnlineUsers.id, userId: sysOnlineUsers.userId })
    .from(sysOnlineUsers)
    .where(inArray(sysOnlineUsers.userId, uniqueUserIds));
  await tx
    .delete(sysOnlineUsers)
    .where(inArray(sysOnlineUsers.userId, uniqueUserIds));

  const seenUserIds = new Set<number>();
  const result: RevokedOnlineSession[] = onlineUsers.map(
    (row: { id: number; userId: number | null }) => {
      const uid = row.userId ?? 0;
      if (uid > 0) seenUserIds.add(uid);
      return {
        id: row.id,
        userId: uid,
      };
    },
  );
  for (const uid of uniqueUserIds) {
    if (uid > 0 && !seenUserIds.has(uid)) {
      result.push({ id: null, userId: uid });
    }
  }
  return result;
}

export async function clearRevokedOnlineCredentials(
  sessions: readonly RevokedOnlineSession[],
): Promise<void> {
  if (sessions.length === 0) return;

  const userIdByOnlineId = new Map<number, number>();
  const userIds = new Set<number>();
  for (const session of sessions) {
    if (session.userId > 0) userIds.add(session.userId);
    if (session.id !== null && session.id > 0) {
      userIdByOnlineId.set(session.id, session.userId);
    }
  }

  if (userIds.size > 0) {
    const redisLists = await Promise.all(
      [...userIds].map(async (uid) => ({
        uid,
        onlineIds: await getUserOnlineUserIds(uid),
      })),
    );
    for (const { uid, onlineIds } of redisLists) {
      for (const onlineId of onlineIds) {
        if (!userIdByOnlineId.has(onlineId)) {
          userIdByOnlineId.set(onlineId, uid);
        }
      }
    }
  }

  if (userIdByOnlineId.size === 0) return;

  await Promise.all(
    [...userIdByOnlineId.entries()].map(([onlineId, userId]) =>
      removeUserCredentialByOnlineUserId(
        onlineId,
        userId > 0 ? { userId } : undefined,
      ),
    ),
  );
}
