import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { eq, and, isNotNull, sql, asc, inArray } from "drizzle-orm";
import {
  getAuth,
  getAuthEmail,
  PASSWORD_HASH_ROUNDS,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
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
  sysUserRoles,
  sysApiPermissions,
  sysRoleApiPermissions,
  sysPages,
  sysRolePages,
  sysOnlineUsers,
  sysLoginLogs,
} from "../db/schema";
import {
  getAccessTokenTtlSeconds,
  getUserCredentialByRefreshToken,
  removeUserCredentialByOnlineUserId,
  replaceUserCredential,
  storeUserCredential,
} from "@hono-elplus-admin/redis";
import { isPublicIp, lookupIpAddress } from "./ip.service";
import { resolveUserHomePath } from "./home-page";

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
  if (
    password.length < PASSWORD_MIN_LENGTH ||
    password.length > PASSWORD_MAX_LENGTH
  ) {
    throw new BadRequestException(
      `Password length must be between ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters`,
    );
  }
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
      !(await bcrypt.compare(currentPassword, user.password))
    ) {
      throw new BadRequestException("Current password is incorrect");
    }

    const now = new Date();
    const passwordHash = await bcrypt.hash(password, PASSWORD_HASH_ROUNDS);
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

  await Promise.all(
    onlineUserIds.map((onlineUserId) =>
      removeUserCredentialByOnlineUserId(onlineUserId),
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
): Promise<string> {
  const db = await getDb();
  const auth = await getAuth(request);
  const email = getAuthEmail(user.id);
  const [linkedUser] = await db
    .select({ id: authUsers.id })
    .from(authUsers)
    .where(eq(authUsers.legacyUserId, user.id))
    .limit(1);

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
    return signedUp.token;
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(authUsers)
      .set({
        name: user.username,
        email,
        image: null,
        updatedAt: now,
      } as Partial<typeof authUsers.$inferInsert>)
      .where(eq(authUsers.id, linkedUser.id));

    const [credentialAccount] = await tx
      .select({ id: authAccounts.id })
      .from(authAccounts)
      .where(
        and(
          eq(authAccounts.userId, linkedUser.id),
          eq(authAccounts.providerId, "credential"),
        ),
      )
      .limit(1);

    if (credentialAccount) {
      await tx
        .update(authAccounts)
        .set({ password: user.password, updatedAt: now } as Partial<
          typeof authAccounts.$inferInsert
        >)
        .where(eq(authAccounts.id, credentialAccount.id));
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

  const signedIn = await auth.api.signInEmail({
    body: { email, password, rememberMe: true },
  });
  if (!signedIn.token) {
    throw new ServiceUnavailableException(
      "Failed to create authentication session",
    );
  }
  return signedIn.token;
}

export async function login(
  username: string,
  password: string,
  request: Request,
  clientInfo?: { ip?: string; ua?: string },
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
    void recordFailedLoginLog(username, 0, clientInfo);
    throw new UnauthorizedException("Invalid username or password");
  }
  if (user.status !== 1) {
    void recordFailedLoginLog(username, user.id, clientInfo);
    throw new ForbiddenException("Account is disabled");
  }

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) {
    void recordFailedLoginLog(username, user.id, clientInfo);
    throw new UnauthorizedException("Invalid username or password");
  }

  const roles = await db
    .select({
      id: sysRoles.id,
      code: sysRoles.code,
      homePageId: sysRoles.homePageId,
    })
    .from(sysRoles)
    .innerJoin(sysUserRoles, eq(sysRoles.id, sysUserRoles.roleId))
    .where(and(eq(sysUserRoles.userId, user.id), eq(sysRoles.status, 1)))
    .orderBy(asc(sysRoles.id));

  const roleCodes = roles.map((r) => r.code);
  const roleIds = roles.map((role) => role.id);

  let homePath = "";
  const rolesWithHome = roles.filter((role) => role.homePageId !== null);
  if (rolesWithHome.length > 0) {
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
      db
        .select({
          roleId: sysRolePages.roleId,
          pageId: sysRolePages.pageId,
        })
        .from(sysRolePages)
        .where(
          inArray(
            sysRolePages.roleId,
            rolesWithHome.map((role) => role.id),
          ),
        ),
    ]);

    homePath = resolveUserHomePath(
      rolesWithHome.map((role) => ({
        roleId: role.id,
        code: role.code,
        homePageId: role.homePageId,
      })),
      allPages,
      rolePageGrants,
    );
  }

  const buttonPerms = await db
    .selectDistinct({ auths: sysPages.auths })
    .from(sysPages)
    .innerJoin(sysRolePages, eq(sysPages.id, sysRolePages.pageId))
    .innerJoin(sysUserRoles, eq(sysRolePages.roleId, sysUserRoles.roleId))
    .innerJoin(sysRoles, eq(sysUserRoles.roleId, sysRoles.id))
    .where(
      and(
        eq(sysUserRoles.userId, user.id),
        eq(sysRoles.status, 1),
        eq(sysPages.menuType, 1),
        eq(sysPages.status, 1),
        isNotNull(sysPages.auths),
        sql`${sysPages.auths} != ''`,
      ),
    );
  const apiPerms = roleIds.length
    ? await db
        .selectDistinct({ code: sysApiPermissions.code })
        .from(sysRoleApiPermissions)
        .innerJoin(
          sysApiPermissions,
          eq(sysRoleApiPermissions.apiPermissionId, sysApiPermissions.id),
        )
        .where(
          and(
            inArray(sysRoleApiPermissions.roleId, roleIds),
            eq(sysApiPermissions.status, 1),
          ),
        )
    : [];
  const buttonPermissions = buttonPerms.map((p) => p.auths!).filter(Boolean);
  const apiPermissions = apiPerms.map((p) => p.code);

  const accessToken = await issueBetterAuthSession(user, password, request);
  const refreshToken = accessToken;
  let credentialStored = false;
  let onlineUserId: number | null = null;

  try {
    const { browser, system } = parseUserAgentInfo(clientInfo?.ua || "");
    const ip = clientInfo?.ip || "127.0.0.1";

    const [onlineUser] = await db
      .insert(sysOnlineUsers)
      .values({
        userId: user.id,
        username: user.username,
        ip,
        address: "",
        system,
        browser,
        loginTime: new Date(),
      } as typeof sysOnlineUsers.$inferInsert)
      .$returningId();

    if (onlineUser?.id) {
      onlineUserId = onlineUser.id;
      credentialStored = await storeUserCredential({
        userId: user.id,
        username: user.username,
        onlineUserId: onlineUser.id,
        accessToken,
        refreshToken,
      });
    }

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
      void lookupIpAddress(ip)
        .then((address) => {
          if (!address) return;
          void getDb()
            .then((addressDb) =>
              Promise.all([
                onlineUser?.id
                  ? addressDb
                      .update(sysOnlineUsers)
                      .set({ address } as Partial<
                        typeof sysOnlineUsers.$inferInsert
                      >)
                      .where(eq(sysOnlineUsers.id, onlineUser.id))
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
  } catch {
    /* handled below if credential storage failed */
  }

  if (!credentialStored) {
    if (onlineUserId) {
      await db
        .delete(sysOnlineUsers)
        .where(eq(sysOnlineUsers.id, onlineUserId));
    }
    throw new ServiceUnavailableException(
      "Failed to persist session credentials, please try again",
    );
  }

  return {
    username: user.username,
    roles: roleCodes,
    permissions: roleCodes.includes("admin") ? ["*:*:*"] : buttonPermissions,
    apiPermissions: roleCodes.includes("admin") ? ["*"] : apiPermissions,
    homePath,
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
  const hashedPassword = await bcrypt.hash(password, PASSWORD_HASH_ROUNDS);

  return db.transaction(async (tx) => {
    const [existingUser] = await tx
      .select({ id: sysUsers.id })
      .from(sysUsers)
      .where(eq(sysUsers.username, username))
      .limit(1);
    if (existingUser) {
      throw new ConflictException("Username already exists");
    }

    const [result] = await tx.insert(sysUsers).values({
      username,
      email,
      password: hashedPassword,
      status: 1,
    } as typeof sysUsers.$inferInsert);

    const userId = Number(result.insertId);
    const [commonRole] = await tx
      .select({ id: sysRoles.id })
      .from(sysRoles)
      .where(eq(sysRoles.code, "common"))
      .limit(1);

    if (commonRole) {
      await tx.insert(sysUserRoles).values({ userId, roleId: commonRole.id });
    }

    return { id: userId };
  });
}

export async function refreshToken(token: string, request: Request) {
  if (!token) {
    throw new BadRequestException("Refresh token is required");
  }

  const oldCredential = await getUserCredentialByRefreshToken(token);
  if (!oldCredential) {
    throw new UnauthorizedException("Session expired, please sign in again");
  }

  const db = await getDb();
  const [businessUser] = await db
    .select({ id: sysUsers.id, status: sysUsers.status })
    .from(sysUsers)
    .where(eq(sysUsers.id, oldCredential.userId))
    .limit(1);
  if (!businessUser || businessUser.status !== 1) {
    await removeUserCredentialByOnlineUserId(oldCredential.onlineUserId);
    await db
      .delete(sysOnlineUsers)
      .where(eq(sysOnlineUsers.id, oldCredential.onlineUserId));
    throw new UnauthorizedException("Account does not exist or is disabled");
  }

  const auth = await getAuth(request);
  const session = await auth.api.getSession({
    headers: new Headers({ Authorization: `Bearer ${token}` }),
  });
  if (!session || Number(session.user.legacyUserId) !== oldCredential.userId) {
    throw new UnauthorizedException("Session expired, please sign in again");
  }

  const replaced = await replaceUserCredential(oldCredential, {
    userId: oldCredential.userId,
    username: oldCredential.username,
    onlineUserId: oldCredential.onlineUserId,
    accessToken: token,
    refreshToken: token,
  });
  if (!replaced) {
    throw new ServiceUnavailableException(
      "Failed to refresh session credentials, please sign in again",
    );
  }

  return {
    accessToken: token,
    refreshToken: token,
    expires: formatExpires(
      new Date(Date.now() + getAccessTokenTtlSeconds() * 1000),
    ),
  };
}
