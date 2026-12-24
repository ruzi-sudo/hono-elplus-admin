import type { Context, Next } from "hono";
import { and, eq } from "drizzle-orm";
import { getAuth } from "../auth";
import { UnauthorizedException } from "../common/exception";
import { getDb } from "../db";
import { sysOnlineUsers, sysRoles, sysUsers } from "../db/schema";
import {
  getOnlineUserIdByAccessToken,
  getRevokedTokenReason,
  isAccessTokenOnline,
  removeUserCredentialByOnlineUserId,
} from "@hono-elplus-admin/redis";
import { resolveRevokedSessionMessage } from "../service/online-session";

export interface AuthenticatedUser {
  userId: number;
  username: string;
  roleId: number | null;
  roleCode: string | null;
  authUserId: string;
  sessionId: string;
}

export function getAuthenticatedUser(c: Context): AuthenticatedUser {
  const user = c.get("user") as AuthenticatedUser | undefined;
  if (!user) throw new UnauthorizedException();
  return user;
}

async function cleanupInvalidAccessToken(token: string): Promise<void> {
  try {
    const onlineUserId = await getOnlineUserIdByAccessToken(token);
    if (!onlineUserId) return;
    const db = await getDb();
    await db
      .delete(sysOnlineUsers)
      .where(eq(sysOnlineUsers.id, onlineUserId));
    await removeUserCredentialByOnlineUserId(onlineUserId);
  } catch {
    /* best-effort stale session cleanup */
  }
}

export async function authMiddleware(c: Context, next: Next) {
  const authHeader = c.req.header("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new UnauthorizedException("Authentication required");
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new UnauthorizedException("Session expired, please sign in again");
  }

  if (!(await isAccessTokenOnline(token))) {
    const reason = await getRevokedTokenReason(token);
    throw new UnauthorizedException(resolveRevokedSessionMessage(reason));
  }

  try {
    const auth = await getAuth(c.req.raw);
    const authSession = await auth.api.getSession({
      headers: new Headers({
        Authorization: `Bearer ${token}`,
      }),
    });
    if (!authSession) {
      await cleanupInvalidAccessToken(token);
      throw new UnauthorizedException("Session expired, please sign in again");
    }

    const legacyUserId = Number(authSession.user.legacyUserId);
    if (!Number.isSafeInteger(legacyUserId) || legacyUserId <= 0) {
      await cleanupInvalidAccessToken(token);
      throw new UnauthorizedException("Account is not linked to a user");
    }

    const db = await getDb();
    const [businessUser] = await db
      .select({
        id: sysUsers.id,
        username: sysUsers.username,
        status: sysUsers.status,
        roleId: sysRoles.id,
        roleCode: sysRoles.code,
      })
      .from(sysUsers)
      .leftJoin(
        sysRoles,
        and(eq(sysUsers.roleId, sysRoles.id), eq(sysRoles.status, 1)),
      )
      .where(eq(sysUsers.id, legacyUserId))
      .limit(1);

    if (!businessUser || businessUser.status !== 1) {
      await cleanupInvalidAccessToken(token);
      throw new UnauthorizedException("Account does not exist or is disabled");
    }

    const user: AuthenticatedUser = {
      userId: businessUser.id,
      username: businessUser.username,
      roleId: businessUser.roleId ?? null,
      roleCode: businessUser.roleCode ?? null,
      authUserId: authSession.user.id,
      sessionId: authSession.session.id,
    };

    c.set("user", user);
    c.set("authSession", authSession.session);
  } catch (error) {
    if (error instanceof UnauthorizedException) throw error;
    throw new UnauthorizedException("Session expired, please sign in again");
  }

  await next();
}
