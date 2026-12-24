import { inArray } from "drizzle-orm";
import { removeUserCredentialByOnlineUserId } from "@hono-elplus-admin/redis";
import { authSessions, authUsers, sysOnlineUsers } from "../db/schema";

export interface RevokedOnlineSession {
  id: number;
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
  return onlineUsers.map((row: { id: number; userId: number | null }) => ({
    id: row.id,
    userId: row.userId ?? 0,
  }));
}

export async function clearRevokedOnlineCredentials(
  sessions: readonly RevokedOnlineSession[],
): Promise<void> {
  if (sessions.length === 0) return;
  await Promise.all(
    sessions.map((session) =>
      removeUserCredentialByOnlineUserId(
        session.id,
        session.userId > 0 ? { userId: session.userId } : undefined,
      ),
    ),
  );
}
