import { randomBytes, randomUUID } from "node:crypto";
import { eq, and, ne, isNotNull, sql, inArray } from "drizzle-orm";
import {
  getAuth,
  getAuthEmail,
  hashPassword,
  isStrongPassword,
  PASSWORD_POLICY_MESSAGE,
  verifyPassword,
} from "../auth";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "../common/exception";
import { getDb } from "../db";
import {
  authAccounts,
  authSessions,
  authUsers,
  sysUsers,
  sysRoles,
  sysApiPermissions,
  sysRoleApiPermissions,
  sysPages,
  sysRolePages,
  sysOnlineUsers,
  sysLoginLogs,
} from "../db/schema";
import {
  getAccessTokenTtlSeconds,
  getOnlineUserIdByAccessToken,
  getRevokedTokenReason,
  getUserCredentialByOnlineUserId,
  getUserCredentialByRefreshToken,
  getUserOnlineUserIds,
  removeUserCredentialByOnlineUserId,
  replaceUserCredential,
  storeUserCredential,
} from "@hono-elplus-admin/redis";
import { isPublicIp, lookupIpAddress } from "./ip.service";
import { resolveUserHomePath } from "./home-page";
import {
  resolveRevokedSessionMessage,
  selectSupersededBrowserSessions,
  type SupersededBrowserSession,
} from "./online-session";

const DUMMY_PASSWORD_HASH =
  "$2a$10$dvAenDGUE2prXBAKMuhpj.ALgUIIZP59GeeMp/QXqh5QonPgYsZMK";

export function generateOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export function formatExpires(expiresAt: Date): string {
  return expiresAt.toISOString();
}

function parseUserAgentInfo(ua: string): { browser: string; system: string } {
  const browserMatch = ua.match(/(Chrome|Firefox|Safari|Edge|Opera)\/[\d.]+/);
  const browser = browserMatch ? browserMatch[0] : "Unknown";
  const systemMatch = ua.match(/\(([^)]+)\)/);
  let system = "Unknown";
  if (systemMatch) {
    const raw = systemMatch[1];
    if (/Windows NT/.test(raw)) system = "Windows";
    else if (/Mac OS X/.test(raw)) system = "macOS";
    else if (/Linux/.test(raw) && !/Android/.test(raw)) system = "Linux";
    else if (/Android/.test(raw)) system = "Android";
    else if (/iOS/.test(raw)) system = "iOS";
  }
  return { browser, system };
}

async function recordFailedLoginLog(
  username: string,
  userId: number,
  clientInfo?: { ip?: string; ua?: string },
): Promise<void> {
  try {
    const db = await getDb();
    const { browser, system } = parseUserAgentInfo(clientInfo?.ua || "");
    const ip = clientInfo?.ip || "127.0.0.1";
    const [loginLog] = await db
      .insert(sysLoginLogs)
      .values({
        userId,
        username,
        ip,
        address: "",
        system,
        browser,
        status: 0,
        loginTime: new Date(),
      } as typeof sysLoginLogs.$inferInsert)
      .$returningId();

    if (loginLog?.id && isPublicIp(ip)) {
      void lookupIpAddress(ip)
        .then((address) => {
          if (!address) return;
          void getDb()
            .then((addressDb) =>
              addressDb
                .update(sysLoginLogs)
                .set({ address } as Partial<typeof sysLoginLogs.$inferInsert>)
                .where(eq(sysLoginLogs.id, loginLog.id)),
            )
            .catch(() => {});
        })
        .catch(() => {});
    }
  } catch {
    /* best-effort login audit */
  }
}

function assertPasswordPolicy(password: string): void {
  if (!isStrongPassword(password)) {
    throw new BadRequestException(PASSWORD_POLICY_MESSAGE);
  }
}

export interface UserAuthorizationProfile {
  role: string;
  permissions: string[];
  apiPermissions: string[];
  homePath: string;
}

export async function loadUserAuthorizationProfile(
  userId: number,
  dbOrTx?: Awaited<ReturnType<typeof getDb>>,
): Promise<UserAuthorizationProfile> {
  const db = dbOrTx ?? (await getDb());
  const [roleRow] = await db
    .select({
      id: sysRoles.id,
      code: sysRoles.code,
      homePageId: sysRoles.homePageId,
    })
    .from(sysUsers)
    .innerJoin(sysRoles, eq(sysUsers.roleId, sysRoles.id))
    .where(and(eq(sysUsers.id, userId), eq(sysRoles.status, 1)))
    .limit(1);

  if (!roleRow) {
    return {
      role: "",
      permissions: [],
      apiPermissions: [],
      homePath: "",
    };
  }

  let homePath = "";
  if (roleRow.homePageId !== null) {
    const [allPages, rolePageGrants] = await Promise.all([
      db
        .select({
          id: sysPages.id,
          parentId: sysPages.parentId,
          menuType: sysPages.menuType,
          path: sysPages.path,
          component: sysPages.component,
          status: sysPages.status,
          showLink: sysPages.showLink,
        })
        .from(sysPages),
      roleRow.code === "admin"
        ? Promise.resolve([])
        : db
            .select({ pageId: sysRolePages.pageId })
            .from(sysRolePages)
            .where(eq(sysRolePages.roleId, roleRow.id)),
    ]);

    homePath = resolveUserHomePath(
      {
        roleId: roleRow.id,
        code: roleRow.code,
        homePageId: roleRow.homePageId,
      },
      allPages,
      rolePageGrants.map((grant) => grant.pageId),
    );
  }

  if (roleRow.code === "admin") {
    return {
      role: roleRow.code,
      permissions: ["*:*:*"],
      apiPermissions: ["*"],
      homePath,
    };
  }

  const [buttonPerms, apiPerms] = await Promise.all([
    db
      .select({ auths: sysPages.auths })
      .from(sysRolePages)
      .innerJoin(sysPages, eq(sysRolePages.pageId, sysPages.id))
      .where(
        and(
          eq(sysRolePages.roleId, roleRow.id),
          eq(sysPages.menuType, 1),
          eq(sysPages.status, 1),
          isNotNull(sysPages.auths),
          sql`${sysPages.auths} != ''`,
        ),
      ),
    db
      .select({ code: sysApiPermissions.code })
      .from(sysRoleApiPermissions)
      .innerJoin(
        sysApiPermissions,
        eq(sysRoleApiPermissions.apiPermissionId, sysApiPermissions.id),
      )
      .where(
        and(
          eq(sysRoleApiPermissions.roleId, roleRow.id),
          eq(sysApiPermissions.status, 1),
        ),
      ),
  ]);

  return {
    role: roleRow.code,
    permissions: buttonPerms.map((p) => p.auths!).filter(Boolean),
    apiPermissions: apiPerms.map((p) => p.code),
    homePath,
  };
}

async function persistPasswordAndRevokeSessions(
  userId: number,
  password: string,
  currentPassword?: string,
): Promise<void> {
  assertPasswordPolicy(password);

  const db = await getDb();
  const onlineUserIds = await db.transaction(async (tx) => {
    const [user] = await tx
      .select({ id: sysUsers.id, password: sysUsers.password })
      .from(sysUsers)
      .where(eq(sysUsers.id, userId))
      .limit(1);
    if (!user) {
      throw new NotFoundException("User not found");
    }

    if (
      currentPassword !== undefined &&
      !(await verifyPassword(currentPassword, user.password))
    ) {
      throw new BadRequestException("Current password is incorrect");
    }

    const now = new Date();
    const passwordHash = await hashPassword(password);
    await tx
      .update(sysUsers)
      .set({ password: passwordHash, updatedAt: now })
      .where(eq(sysUsers.id, userId));

    const [authUser] = await tx
      .select({ id: authUsers.id })
      .from(authUsers)
      .where(eq(authUsers.legacyUserId, userId))
      .limit(1);
    if (authUser) {
      await tx
        .update(authAccounts)
        .set({ password: passwordHash, updatedAt: now })
        .where(
          and(
            eq(authAccounts.userId, authUser.id),
            eq(authAccounts.providerId, "credential"),
          ),
        );
      await tx
        .delete(authSessions)
        .where(eq(authSessions.userId, authUser.id));
    }

    const onlineUsers = await tx
      .select({ id: sysOnlineUsers.id })
      .from(sysOnlineUsers)
      .where(eq(sysOnlineUsers.userId, userId));
    await tx.delete(sysOnlineUsers).where(eq(sysOnlineUsers.userId, userId));
    return onlineUsers.map((onlineUser) => onlineUser.id);
  });

  const redisOnlineIds = await getUserOnlineUserIds(userId);
  const allOnlineIds = [...new Set([...onlineUserIds, ...redisOnlineIds])];

  await Promise.all(
    allOnlineIds.map((onlineUserId) =>
      removeUserCredentialByOnlineUserId(onlineUserId, { userId }),
    ),
  );
}

export async function changeOwnPassword(
  userId: number,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  await persistPasswordAndRevokeSessions(userId, newPassword, currentPassword);
}

export async function resetUserPassword(
  userId: number,
  newPassword: string,
): Promise<void> {
  await persistPasswordAndRevokeSessions(userId, newPassword);
}

async function issueBetterAuthSession(
  user: {
    id: number;
    username: string;
    password: string;
  },
  password: string,
  request: Request,
): Promise<{ accessToken: string; sessionId: string; authUserId: string }> {
  const db = await getDb();
  const auth = await getAuth(request);
  const email = getAuthEmail(user.id);
  const [linkedUser] = await db
    .select({
      id: authUsers.id,
      name: authUsers.name,
      email: authUsers.email,
      image: authUsers.image,
    })
    .from(authUsers)
    .where(eq(authUsers.legacyUserId, user.id))
    .limit(1);

  let accessToken: string;
  if (!linkedUser) {
    const signedUp = await auth.api.signUpEmail({
      body: {
        name: user.username,
        email,
        password,
        legacyUserId: user.id,
      },
    });
    if (!signedUp.token) {
      throw new ServiceUnavailableException(
        "Failed to create authentication session",
      );
    }
    accessToken = signedUp.token;
  } else {
    const [credentialAccount] = await db
      .select({ id: authAccounts.id, password: authAccounts.password })
      .from(authAccounts)
      .where(
        and(
          eq(authAccounts.userId, linkedUser.id),
          eq(authAccounts.providerId, "credential"),
        ),
      )
      .limit(1);

    const needsUserUpdate =
      linkedUser.name !== user.username ||
      linkedUser.email !== email ||
      linkedUser.image !== null;
    const needsAccountSync =
      !credentialAccount || credentialAccount.password !== user.password;

    if (needsUserUpdate || needsAccountSync) {
      const now = new Date();
      await db.transaction(async (tx) => {
        if (needsUserUpdate) {
          await tx
            .update(authUsers)
            .set({
              name: user.username,
              email,
              image: null,
              updatedAt: now,
            } as Partial<typeof authUsers.$inferInsert>)
            .where(eq(authUsers.id, linkedUser.id));
        }

        if (credentialAccount) {
          if (needsAccountSync) {
            await tx
              .update(authAccounts)
              .set({ password: user.password, updatedAt: now } as Partial<
                typeof authAccounts.$inferInsert
              >)
              .where(eq(authAccounts.id, credentialAccount.id));
          }
          return;
        }

        await tx.insert(authAccounts).values({
          id: randomUUID(),
          accountId: linkedUser.id,
          providerId: "credential",
          userId: linkedUser.id,
          password: user.password,
          createdAt: now,
          updatedAt: now,
        } as typeof authAccounts.$inferInsert);
      });
    }

    const signedIn = await auth.api.signInEmail({
      body: { email, password, rememberMe: true },
    });
    if (!signedIn.token) {
      throw new ServiceUnavailableException(
        "Failed to create authentication session",
      );
    }
    accessToken = signedIn.token;
  }

  const [createdSession] = await db
    .select({ id: authSessions.id, userId: authSessions.userId })
    .from(authSessions)
    .where(eq(authSessions.token, accessToken))
    .limit(1);
  if (!createdSession) {
    throw new ServiceUnavailableException(
      "Failed to locate authentication session",
    );
  }
  return {
    accessToken,
    sessionId: createdSession.id,
    authUserId: createdSession.userId,
  };
}

async function resolveSupersededBrowserSessions(clientInfo?: {
  priorRefreshToken?: string;
  priorAccessToken?: string;
}): Promise<SupersededBrowserSession[]> {
  const candidates: Array<SupersededBrowserSession | null> = [];
  if (clientInfo?.priorRefreshToken) {
    const refreshCred = await getUserCredentialByRefreshToken(
      clientInfo.priorRefreshToken,
    );
    if (refreshCred) {
      candidates.push({
        onlineUserId: refreshCred.onlineUserId,
        sessionId: refreshCred.sessionId,
        userId: refreshCred.userId,
      });
    }
  }
  if (clientInfo?.priorAccessToken) {
    const onlineId = await getOnlineUserIdByAccessToken(
      clientInfo.priorAccessToken,
    );
    if (onlineId) {
      const accessCred = await getUserCredentialByOnlineUserId(onlineId);
      candidates.push({
        onlineUserId: onlineId,
        sessionId: accessCred?.sessionId,
        userId: accessCred?.userId,
      });
    }
  }
  return selectSupersededBrowserSessions(candidates, {
    onlineUserId: null,
    sessionId: "",
  });
}

export async function login(
  username: string,
  password: string,
  request: Request,
  clientInfo?: {
    ip?: string;
    ua?: string;
    priorRefreshToken?: string;
    priorAccessToken?: string;
  },
) {
  const db = await getDb();

  const [user] = await db
    .select({
      id: sysUsers.id,
      username: sysUsers.username,
      password: sysUsers.password,
      email: sysUsers.email,
      status: sysUsers.status,
    })
    .from(sysUsers)
    .where(eq(sysUsers.username, username))
    .limit(1);

  if (!user) {
    await verifyPassword(password, DUMMY_PASSWORD_HASH);
    void recordFailedLoginLog(username, 0, clientInfo);
    throw new UnauthorizedException("Invalid username or password");
  }

  const valid = await verifyPassword(password, user.password);
  if (!valid) {
    void recordFailedLoginLog(username, user.id, clientInfo);
    throw new UnauthorizedException("Invalid username or password");
  }

  if (user.status !== 1) {
    void recordFailedLoginLog(username, user.id, clientInfo);
    throw new ForbiddenException("Account is disabled");
  }

  const [
    authProfile,
    { accessToken, sessionId, authUserId },
    supersededCandidates,
  ] = await Promise.all([
    loadUserAuthorizationProfile(user.id, db),
    issueBetterAuthSession(user, password, request),
    resolveSupersededBrowserSessions(clientInfo).catch(() => []),
  ]);
  const refreshToken = generateOpaqueToken();
  let credentialStored = false;
  let onlineUserId: number | null = null;
  let evictedOnlineIds: number[] = [];
  let enforceSingleSession = false;

  try {
    const { browser, system } = parseUserAgentInfo(clientInfo?.ua || "");
    const ip = clientInfo?.ip || "127.0.0.1";

    const txResult = await db.transaction(async (tx) => {
      const [lockedUser] = await tx
        .select({
          id: sysUsers.id,
          singleSession: sysUsers.singleSession,
        })
        .from(sysUsers)
        .where(eq(sysUsers.id, user.id))
        .for("update");
      const isSingleSession = (lockedUser?.singleSession ?? 0) === 1;
      let priorOnlineIds: number[] = [];

      if (isSingleSession) {
        const existingOnline = await tx
          .select({ id: sysOnlineUsers.id })
          .from(sysOnlineUsers)
          .where(eq(sysOnlineUsers.userId, user.id));
        priorOnlineIds = existingOnline.map((row) => row.id);

        await tx
          .delete(authSessions)
          .where(
            and(
              eq(authSessions.userId, authUserId),
              ne(authSessions.id, sessionId),
            ),
          );
        await tx
          .delete(sysOnlineUsers)
          .where(eq(sysOnlineUsers.userId, user.id));
      }

      const [onlineUser] = await tx
        .insert(sysOnlineUsers)
        .values({
          userId: user.id,
          sessionId,
          username: user.username,
          ip,
          address: "",
          system,
          browser,
          loginTime: new Date(),
        } as typeof sysOnlineUsers.$inferInsert)
        .$returningId();

      return {
        insertedOnlineId: onlineUser?.id ?? null,
        priorOnlineIds,
        isSingleSession,
      };
    });

    onlineUserId = txResult.insertedOnlineId;
    evictedOnlineIds = txResult.priorOnlineIds;
    enforceSingleSession = txResult.isSingleSession;

    if (onlineUserId) {
      credentialStored = await storeUserCredential({
        userId: user.id,
        username: user.username,
        onlineUserId,
        sessionId,
        accessToken,
        refreshToken,
      });
    }

    if (credentialStored) {
      const sameBrowserSessions = selectSupersededBrowserSessions(
        supersededCandidates,
        { onlineUserId, sessionId },
      );
      const sameBrowserOnlineIds = new Set(
        sameBrowserSessions.map((item) => item.onlineUserId),
      );

      if (enforceSingleSession) {
        const redisOnlineIds = await getUserOnlineUserIds(user.id);
        const otherDeviceIds = [
          ...new Set([...evictedOnlineIds, ...redisOnlineIds]),
        ].filter(
          (id) => id !== onlineUserId && !sameBrowserOnlineIds.has(id),
        );
        if (otherDeviceIds.length > 0) {
          await Promise.all(
            otherDeviceIds.map((oldId) =>
              removeUserCredentialByOnlineUserId(oldId, {
                reason: "replaced",
                userId: user.id,
              }),
            ),
          );
        }
      }

      if (sameBrowserSessions.length > 0) {
        const oldOnlineIds = sameBrowserSessions.map(
          (item) => item.onlineUserId,
        );
        const oldSessionIds = sameBrowserSessions
          .map((item) => item.sessionId)
          .filter(
            (id): id is string => Boolean(id) && id !== sessionId,
          );
        await db
          .transaction(async (tx) => {
            if (oldSessionIds.length > 0) {
              await tx
                .delete(authSessions)
                .where(inArray(authSessions.id, oldSessionIds));
            }
            await tx
              .delete(sysOnlineUsers)
              .where(inArray(sysOnlineUsers.id, oldOnlineIds));
          })
          .catch(() => {});

        await Promise.all(
          sameBrowserSessions.map((item) =>
            removeUserCredentialByOnlineUserId(
              item.onlineUserId,
              item.userId ? { userId: item.userId } : undefined,
            ),
          ),
        );
      }
    }

    try {
      const [loginLog] = await db
        .insert(sysLoginLogs)
        .values({
          userId: user.id,
          username: user.username,
          ip,
          address: "",
          system,
          browser,
          status: 1,
          loginTime: new Date(),
        } as typeof sysLoginLogs.$inferInsert)
        .$returningId();

      if (isPublicIp(ip)) {
        const currentOnlineId = onlineUserId;
        void lookupIpAddress(ip)
          .then((address) => {
            if (!address) return;
            void getDb()
              .then((addressDb) =>
                Promise.all([
                  currentOnlineId
                    ? addressDb
                        .update(sysOnlineUsers)
                        .set({ address } as Partial<
                          typeof sysOnlineUsers.$inferInsert
                        >)
                        .where(eq(sysOnlineUsers.id, currentOnlineId))
                    : Promise.resolve(),
                  loginLog?.id
                    ? addressDb
                        .update(sysLoginLogs)
                        .set({ address } as Partial<
                          typeof sysLoginLogs.$inferInsert
                        >)
                        .where(eq(sysLoginLogs.id, loginLog.id))
                    : Promise.resolve(),
                ]),
              )
              .catch(() => {});
          })
          .catch(() => {});
      }
    } catch (loginLogErr) {
      console.error("[Auth] Failed to record sign-in log:", loginLogErr);
    }
  } catch (err) {
    console.error("[Auth] Failed to persist session credentials:", err);
  }

  if (!credentialStored) {
    if (onlineUserId) {
      await db
        .delete(sysOnlineUsers)
        .where(eq(sysOnlineUsers.id, onlineUserId))
        .catch(() => {});
    }
    await db
      .delete(authSessions)
      .where(eq(authSessions.id, sessionId))
      .catch(() => {});
    throw new ServiceUnavailableException(
      "Failed to persist session credentials, please try again",
    );
  }

  return {
    username: user.username,
    role: authProfile.role,
    permissions: authProfile.permissions,
    apiPermissions: authProfile.apiPermissions,
    homePath: authProfile.homePath,
    accessToken,
    refreshToken,
    expires: formatExpires(
      new Date(Date.now() + getAccessTokenTtlSeconds() * 1000),
    ),
  };
}

export async function register(
  username: string,
  email: string,
  password: string,
  confirmPassword: string,
) {
  assertPasswordPolicy(password);
  if (password !== confirmPassword) {
    throw new BadRequestException("Passwords do not match");
  }

  const db = await getDb();
  const hashedPassword = await hashPassword(password);

  return db.transaction(async (tx) => {
    const [existingUser] = await tx
      .select({ id: sysUsers.id })
      .from(sysUsers)
      .where(eq(sysUsers.username, username))
      .limit(1);
    if (existingUser) {
      throw new ConflictException("Username already exists");
    }

    const [commonRole] = await tx
      .select({ id: sysRoles.id })
      .from(sysRoles)
      .where(eq(sysRoles.code, "common"))
      .limit(1);

    const [result] = await tx.insert(sysUsers).values({
      username,
      email,
      password: hashedPassword,
      status: 1,
      roleId: commonRole?.id ?? null,
    } as typeof sysUsers.$inferInsert);

    const userId = Number(result.insertId);
    return { id: userId };
  });
}

export async function refreshToken(
  token: string,
  request: Request,
  clientInfo?: { ip?: string; ua?: string },
) {
  if (!token) {
    throw new BadRequestException("Refresh token is required");
  }

  const oldCredential = await getUserCredentialByRefreshToken(token);
  if (!oldCredential) {
    const revokedReason = await getRevokedTokenReason(token);
    throw new UnauthorizedException(
      resolveRevokedSessionMessage(revokedReason),
    );
  }

  const db = await getDb();
  const [businessUser] = await db
    .select({
      id: sysUsers.id,
      username: sysUsers.username,
      status: sysUsers.status,
    })
    .from(sysUsers)
    .where(eq(sysUsers.id, oldCredential.userId))
    .limit(1);
  if (!businessUser || businessUser.status !== 1) {
    await removeUserCredentialByOnlineUserId(oldCredential.onlineUserId, {
      userId: oldCredential.userId,
    });
    await db
      .delete(sysOnlineUsers)
      .where(eq(sysOnlineUsers.id, oldCredential.onlineUserId));
    throw new UnauthorizedException("Account does not exist or is disabled");
  }

  const auth = await getAuth(request);
  const session = await auth.api.getSession({
    headers: new Headers({
      Authorization: `Bearer ${oldCredential.accessToken}`,
    }),
  });
  if (!session || Number(session.user.legacyUserId) !== oldCredential.userId) {
    await removeUserCredentialByOnlineUserId(oldCredential.onlineUserId, {
      userId: oldCredential.userId,
    });
    await db
      .delete(sysOnlineUsers)
      .where(eq(sysOnlineUsers.id, oldCredential.onlineUserId));
    throw new UnauthorizedException("Session expired, please sign in again");
  }

  const nextAccessToken = generateOpaqueToken();
  const nextRefreshToken = generateOpaqueToken();
  const { browser, system } = parseUserAgentInfo(clientInfo?.ua || "");
  const ip = clientInfo?.ip || "127.0.0.1";

  const {
    nextOnlineUserId,
    createdNewOnlineRow,
    evictedOnlineIds,
    enforceSingleSession,
  } = await db.transaction(async (tx) => {
    const [lockedUser] = await tx
      .select({
        id: sysUsers.id,
        singleSession: sysUsers.singleSession,
      })
      .from(sysUsers)
      .where(eq(sysUsers.id, oldCredential.userId))
      .for("update");
    if (!lockedUser) {
      throw new UnauthorizedException(
        "Account does not exist or is disabled",
      );
    }

    const [updateResult] = await tx
      .update(authSessions)
      .set({ token: nextAccessToken, updatedAt: new Date() })
      .where(
        and(
          eq(authSessions.id, session.session.id),
          eq(authSessions.token, oldCredential.accessToken),
        ),
      );
    if (!updateResult || Number(updateResult.affectedRows ?? 0) === 0) {
      throw new UnauthorizedException("Session expired, please sign in again");
    }

    const isSingleSession = (lockedUser.singleSession ?? 0) === 1;
    let evictedIds: number[] = [];

    const [existingOnline] = await tx
      .select({ id: sysOnlineUsers.id, sessionId: sysOnlineUsers.sessionId })
      .from(sysOnlineUsers)
      .where(eq(sysOnlineUsers.id, oldCredential.onlineUserId))
      .limit(1);

    if (isSingleSession) {
      await tx
        .delete(authSessions)
        .where(
          and(
            eq(authSessions.userId, session.session.userId),
            ne(authSessions.id, session.session.id),
          ),
        );
      const otherOnlineRows = await tx
        .select({ id: sysOnlineUsers.id })
        .from(sysOnlineUsers)
        .where(
          existingOnline
            ? and(
                eq(sysOnlineUsers.userId, oldCredential.userId),
                ne(sysOnlineUsers.id, existingOnline.id),
              )
            : eq(sysOnlineUsers.userId, oldCredential.userId),
        );
      evictedIds = otherOnlineRows.map((row) => row.id);
      if (evictedIds.length > 0) {
        await tx
          .delete(sysOnlineUsers)
          .where(inArray(sysOnlineUsers.id, evictedIds));
      }
    }

    if (existingOnline) {
      if (existingOnline.sessionId !== session.session.id) {
        await tx
          .update(sysOnlineUsers)
          .set({
            sessionId: session.session.id,
            username: businessUser.username,
          } as Partial<typeof sysOnlineUsers.$inferInsert>)
          .where(eq(sysOnlineUsers.id, existingOnline.id));
      }
      return {
        nextOnlineUserId: existingOnline.id,
        createdNewOnlineRow: false,
        evictedOnlineIds: evictedIds,
        enforceSingleSession: isSingleSession,
      };
    }

    const [restoredOnline] = await tx
      .insert(sysOnlineUsers)
      .values({
        userId: oldCredential.userId,
        sessionId: session.session.id,
        username: businessUser.username,
        ip,
        address: "",
        system,
        browser,
        loginTime: new Date(),
      } as typeof sysOnlineUsers.$inferInsert)
      .$returningId();

    return {
      nextOnlineUserId: restoredOnline?.id ?? oldCredential.onlineUserId,
      createdNewOnlineRow: Boolean(restoredOnline?.id),
      evictedOnlineIds: evictedIds,
      enforceSingleSession: isSingleSession,
    };
  });

  const replaced = await replaceUserCredential(oldCredential, {
    userId: oldCredential.userId,
    username: businessUser.username,
    onlineUserId: nextOnlineUserId,
    sessionId: session.session.id,
    accessToken: nextAccessToken,
    refreshToken: nextRefreshToken,
  });
  if (!replaced) {
    await db
      .update(authSessions)
      .set({ token: oldCredential.accessToken, updatedAt: new Date() })
      .where(
        and(
          eq(authSessions.id, session.session.id),
          eq(authSessions.token, nextAccessToken),
        ),
      )
      .catch(() => {});
    if (createdNewOnlineRow) {
      await db
        .delete(sysOnlineUsers)
        .where(eq(sysOnlineUsers.id, nextOnlineUserId))
        .catch(() => {});
    }
    throw new ServiceUnavailableException(
      "Failed to refresh session credentials, please sign in again",
    );
  }

  if (enforceSingleSession) {
    const redisOnlineIds = await getUserOnlineUserIds(oldCredential.userId);
    const idsToEvict = [
      ...new Set([...evictedOnlineIds, ...redisOnlineIds]),
    ].filter((id) => id !== nextOnlineUserId);
    if (idsToEvict.length > 0) {
      await Promise.all(
        idsToEvict.map((oldId) =>
          removeUserCredentialByOnlineUserId(oldId, {
            reason: "replaced",
            userId: oldCredential.userId,
          }),
        ),
      );
    }
  }

  if (createdNewOnlineRow && isPublicIp(ip)) {
    void lookupIpAddress(ip)
      .then((address) => {
        if (!address) return;
        void getDb()
          .then((addressDb) =>
            addressDb
              .update(sysOnlineUsers)
              .set({ address } as Partial<typeof sysOnlineUsers.$inferInsert>)
              .where(eq(sysOnlineUsers.id, nextOnlineUserId)),
          )
          .catch(() => {});
      })
      .catch(() => {});
  }

  const authProfile = await loadUserAuthorizationProfile(
    oldCredential.userId,
    db,
  );

  return {
    username: businessUser.username,
    role: authProfile.role,
    permissions: authProfile.permissions,
    apiPermissions: authProfile.apiPermissions,
    homePath: authProfile.homePath,
    accessToken: nextAccessToken,
    refreshToken: nextRefreshToken,
    expires: formatExpires(
      new Date(Date.now() + getAccessTokenTtlSeconds() * 1000),
    ),
  };
}
