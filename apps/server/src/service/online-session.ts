import type { CredentialRevocationReason } from "@hono-elplus-admin/redis";

export function resolveRevokedSessionMessage(
  reason: CredentialRevocationReason | null,
): string {
  if (reason === "replaced") {
    return "Your account signed in on another device, please sign in again";
  }
  if (reason === "forced_offline") {
    return "Your session was terminated by an administrator, please sign in again";
  }
  return "Session expired, please sign in again";
}

export function selectStaleOnlineUserIds(
  rows: ReadonlyArray<{
    id: number;
    userId: number | null;
    sessionId: string | null;
  }>,
  activeRedisIds: ReadonlySet<number> | null,
  activeAuthSessions: {
    sessionIds: ReadonlySet<string>;
    userIds: ReadonlySet<number>;
  },
): number[] {
  if (activeRedisIds !== null) {
    return rows
      .filter((row) => !activeRedisIds.has(row.id))
      .map((row) => row.id);
  }

  return rows
    .filter((row) => {
      if (row.sessionId) {
        return !activeAuthSessions.sessionIds.has(row.sessionId);
      }
      return !row.userId || !activeAuthSessions.userIds.has(row.userId);
    })
    .map((row) => row.id);
}

export function selectSessionsToEvictOnSingleSessionEnable(
  rows: ReadonlyArray<{
    id: number;
    sessionId: string | null;
    loginTime: Date | null;
  }>,
): Array<{ id: number; sessionId: string | null }> {
  if (rows.length <= 1) return [];
  const sorted = [...rows].sort((a, b) => {
    const timeDiff = (b.loginTime?.getTime() ?? 0) - (a.loginTime?.getTime() ?? 0);
    if (timeDiff !== 0) return timeDiff;
    return b.id - a.id;
  });
  return sorted.slice(1).map(({ id, sessionId }) => ({ id, sessionId }));
}

export interface SupersededBrowserSession {
  onlineUserId: number;
  sessionId?: string;
  userId?: number;
}

export function selectSupersededBrowserSessions(
  candidates: ReadonlyArray<SupersededBrowserSession | null | undefined>,
  current: { onlineUserId: number | null; sessionId: string },
): SupersededBrowserSession[] {
  const byOnlineId = new Map<number, SupersededBrowserSession>();
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (
      !Number.isSafeInteger(candidate.onlineUserId) ||
      candidate.onlineUserId <= 0
    ) {
      continue;
    }
    if (
      (current.onlineUserId !== null &&
        candidate.onlineUserId === current.onlineUserId) ||
      (candidate.sessionId && candidate.sessionId === current.sessionId)
    ) {
      continue;
    }
    if (!byOnlineId.has(candidate.onlineUserId)) {
      byOnlineId.set(candidate.onlineUserId, candidate);
    }
  }
  return [...byOnlineId.values()];
}
