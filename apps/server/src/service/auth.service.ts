import bcrypt from "bcryptjs";
import {
  PasswordSchema,
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH
} from "@hono-elplus-admin/shared/validation";
import { randomBytes, randomUUID } from "node:crypto";
import { BIZ_CODE } from "@hono-elplus-admin/shared";
import { eq, and, isNotNull, sql, asc, inArray } from "drizzle-orm";
import { getAuth, getAuthEmail, PASSWORD_HASH_ROUNDS } from "../auth";
import { getDb } from "@hono-elplus-admin/db";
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
  sysLoginLogs
} from "@hono-elplus-admin/db/schema";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  getUserCredentialByRefreshToken,
  removeUserCredentialByOnlineUserId,
  replaceUserCredential,
  storeUserCredential,
  allowLoginAttempt,
  clearLoginAttempts
} from "./redis.service";
import { isPublicIp, lookupIpAddress } from "./ip.service";
import { env } from "../env";
import { runBackgroundTask } from "./background-tasks";
import { resolveUserHomePath } from "./home-page";
import {
  ApiException,
  ForbiddenException,
  ParamsException,
  ServiceUnavailableException,
  TooManyRequestsException,
  UnauthorizedException
} from "../common/exception";

function formatExpires(expiresAt: Date): string {
  return expiresAt.toISOString();
}

function assertPasswordPolicy(password: string): void {
  if (!PasswordSchema.safeParse(password).success) {
    throw new ApiException(BIZ_CODE.AUTH_PASSWORD_LENGTH, 400, {
      params: { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_BYTES }
    });
  }
}

async function persistPasswordAndRevokeSessions(
  userId: number,
  password: string,
  currentPassword?: string
): Promise<void> {
  assertPasswordPolicy(password);

  const db = await getDb();
  const onlineUserIds = await db.transaction(async tx => {
    const [user] = await tx
      .select({ id: sysUsers.id, password: sysUsers.password })
      .from(sysUsers)
      .where(eq(sysUsers.id, userId))
      .limit(1)
      .for("update");
    if (!user) {
      throw new ApiException(BIZ_CODE.USER_NOT_FOUND, 404);
    }

    if (currentPassword !== undefined && !(await bcrypt.compare(currentPassword, user.password))) {
      throw new ParamsException(BIZ_CODE.AUTH_CURRENT_PASSWORD);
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
          and(eq(authAccounts.userId, authUser.id), eq(authAccounts.providerId, "credential"))
        );
      await tx.delete(authSessions).where(eq(authSessions.userId, authUser.id));
    }

    const onlineUsers = await tx
      .select({ id: sysOnlineUsers.id })
      .from(sysOnlineUsers)
      .where(eq(sysOnlineUsers.userId, userId));
    return onlineUsers.map(onlineUser => onlineUser.id);
  });

  await Promise.all(
    onlineUserIds.map(async onlineUserId => {
      await removeUserCredentialByOnlineUserId(onlineUserId);
      await db.delete(sysOnlineUsers).where(eq(sysOnlineUsers.id, onlineUserId));
    })
  );
}

export async function changeOwnPassword(
  userId: number,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  await persistPasswordAndRevokeSessions(userId, newPassword, currentPassword);
}

export async function resetUserPassword(userId: number, newPassword: string): Promise<void> {
  await persistPasswordAndRevokeSessions(userId, newPassword);
}

async function issueBetterAuthSession(
  user: {
    id: number;
    username: string;
    password: string;
  },
  password: string,
  request: Request
): Promise<string> {
  const db = await getDb();
  const auth = await getAuth(request);
  const email = getAuthEmail(user.id);
  const [linkedUser] = await db
    .select({ id: authUsers.id })
    .from(authUsers)
    .where(eq(authUsers.legacyUserId, user.id))
    .limit(1);

  const now = new Date();
  await db.transaction(async tx => {
    if (!linkedUser) {
      // This is a link of an already verified credential, not a new password write.
      const authUserId = randomUUID();
      await tx.insert(authUsers).values({
        id: authUserId,
        name: user.username,
        email,
        legacyUserId: user.id,
        createdAt: now,
        updatedAt: now
      });
      await tx.insert(authAccounts).values({
        id: randomUUID(),
        accountId: authUserId,
        providerId: "credential",
        userId: authUserId,
        password: user.password,
        createdAt: now,
        updatedAt: now
      });
      return;
    }
    await tx
      .update(authUsers)
      .set({
        name: user.username,
        email,
        image: null,
        updatedAt: now
      } as Partial<typeof authUsers.$inferInsert>)
      .where(eq(authUsers.id, linkedUser.id));

    const [credentialAccount] = await tx
      .select({ id: authAccounts.id })
      .from(authAccounts)
      .where(and(eq(authAccounts.userId, linkedUser.id), eq(authAccounts.providerId, "credential")))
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
      updatedAt: now
    } as typeof authAccounts.$inferInsert);
  });

  const signedIn = await auth.api.signInEmail({
    body: { email, password, rememberMe: true }
  });
  if (!signedIn.token) {
    throw new ServiceUnavailableException();
  }
  return signedIn.token;
}

async function createLogin(
  username: string,
  password: string,
  request: Request,
  clientInfo?: { ip?: string; ua?: string }
) {
  if (!(await allowLoginAttempt(username, clientInfo?.ip || "127.0.0.1"))) {
    throw new TooManyRequestsException();
  }
  const db = await getDb();

  const [user] = await db
    .select({
      id: sysUsers.id,
      username: sysUsers.username,
      password: sysUsers.password,
      email: sysUsers.email,
      status: sysUsers.status
    })
    .from(sysUsers)
    .where(eq(sysUsers.username, username))
    .limit(1);

  if (!user) {
    throw new ParamsException(BIZ_CODE.AUTH_INVALID_CREDENTIALS);
  }
  if (user.status !== 1) {
    throw new ParamsException(BIZ_CODE.AUTH_DISABLED);
  }

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) {
    throw new ParamsException(BIZ_CODE.AUTH_INVALID_CREDENTIALS);
  }
  await clearLoginAttempts(username, clientInfo?.ip || "127.0.0.1");

  const roles = await db
    .select({
      id: sysRoles.id,
      code: sysRoles.code,
      homePageId: sysRoles.homePageId
    })
    .from(sysRoles)
    .innerJoin(sysUserRoles, eq(sysRoles.id, sysUserRoles.roleId))
    .where(and(eq(sysUserRoles.userId, user.id), eq(sysRoles.status, 1)))
    .orderBy(asc(sysRoles.id));

  const roleCodes = roles.map(r => r.code);
  const roleIds = roles.map(role => role.id);

  let homePath = "";
  const rolesWithHome = roles.filter(role => role.homePageId !== null);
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
          showLink: sysPages.showLink
        })
        .from(sysPages),
      db
        .select({
          roleId: sysRolePages.roleId,
          pageId: sysRolePages.pageId
        })
        .from(sysRolePages)
        .where(
          inArray(
            sysRolePages.roleId,
            rolesWithHome.map(role => role.id)
          )
        )
    ]);

    homePath = resolveUserHomePath(
      rolesWithHome.map(role => ({
        roleId: role.id,
        code: role.code,
        homePageId: role.homePageId
      })),
      allPages,
      rolePageGrants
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
        sql`${sysPages.auths} != ''`
      )
    );
  const apiPerms = roleIds.length
    ? await db
        .selectDistinct({ code: sysApiPermissions.code })
        .from(sysRoleApiPermissions)
        .innerJoin(
          sysApiPermissions,
          eq(sysRoleApiPermissions.apiPermissionId, sysApiPermissions.id)
        )
        .where(and(inArray(sysRoleApiPermissions.roleId, roleIds), eq(sysApiPermissions.status, 1)))
    : [];
  const buttonPermissions = buttonPerms.map(p => p.auths!).filter(Boolean);
  const apiPermissions = apiPerms.map(p => p.code);

  const accessToken = await issueBetterAuthSession(user, password, request);
  const [currentUser] = await db
    .select({ password: sysUsers.password, status: sysUsers.status })
    .from(sysUsers)
    .where(eq(sysUsers.id, user.id))
    .limit(1);
  if (!currentUser || currentUser.password !== user.password || currentUser.status !== 1) {
    await db.delete(authSessions).where(eq(authSessions.token, accessToken));
    throw new UnauthorizedException();
  }
  const sessionRefreshToken = randomBytes(32).toString("base64url");
  let credentialStored = false;
  let onlineUserId: number | null = null;

  // 记录在线用户
  try {
    const ua = clientInfo?.ua || "";
    const browserMatch = ua.match(/(Chrome|Firefox|Safari|Edge|Opera)\/[\d.]+/);
    const browser = browserMatch ? browserMatch[0] : "未知";
    const systemMatch = ua.match(/\(([^)]+)\)/);
    let system = "未知";
    if (systemMatch) {
      const raw = systemMatch[1];
      if (/Windows NT/.test(raw)) system = "Windows";
      else if (/Mac OS X/.test(raw)) system = "macOS";
      else if (/Linux/.test(raw) && !/Android/.test(raw)) system = "Linux";
      else if (/Android/.test(raw)) system = "Android";
      else if (/iOS/.test(raw)) system = "iOS";
    }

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
        loginTime: new Date()
      } as typeof sysOnlineUsers.$inferInsert)
      .$returningId();

    if (onlineUser?.id) {
      onlineUserId = onlineUser.id;
      credentialStored = await storeUserCredential({
        userId: user.id,
        username: user.username,
        onlineUserId: onlineUser.id,
        accessToken,
        refreshToken: sessionRefreshToken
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
        loginTime: new Date()
      } as typeof sysLoginLogs.$inferInsert)
      .$returningId();

    if (env.ENABLE_IP_GEOLOCATION && isPublicIp(ip)) {
      runBackgroundTask(
        "auth.address_update_failed",
        async () => {
          const address = await lookupIpAddress(ip);
          if (!address) return;
          const addressDb = await getDb();
          await Promise.all([
            onlineUser?.id
              ? addressDb
                  .update(sysOnlineUsers)
                  .set({ address } as Partial<typeof sysOnlineUsers.$inferInsert>)
                  .where(eq(sysOnlineUsers.id, onlineUser.id))
              : Promise.resolve(),
            loginLog?.id
              ? addressDb
                  .update(sysLoginLogs)
                  .set({ address } as Partial<typeof sysLoginLogs.$inferInsert>)
                  .where(eq(sysLoginLogs.id, loginLog.id))
              : Promise.resolve()
          ]);
        },
        { actorId: user.id }
      );
    }
  } catch (cause) {
    if (!credentialStored) {
      if (onlineUserId) {
        await db.delete(sysOnlineUsers).where(eq(sysOnlineUsers.id, onlineUserId));
      }
      await db.delete(authSessions).where(eq(authSessions.token, accessToken));
      throw new ServiceUnavailableException(undefined, cause);
    }
    // 登录审计及地址补全失败不撤销已经创建的会话。
  }

  if (!credentialStored) {
    if (onlineUserId) {
      await db.delete(sysOnlineUsers).where(eq(sysOnlineUsers.id, onlineUserId));
    }
    await db.delete(authSessions).where(eq(authSessions.token, accessToken));
    throw new ServiceUnavailableException();
  }

  return {
    username: user.username,
    roles: roleCodes,
    permissions: roleCodes.includes("admin") ? ["*:*:*"] : buttonPermissions,
    apiPermissions: roleCodes.includes("admin") ? ["*"] : apiPermissions,
    homePath,
    accessToken,
    refreshToken: sessionRefreshToken,
    expires: formatExpires(new Date(Date.now() + ACCESS_TOKEN_TTL_SECONDS * 1000))
  };
}

async function createRegistration(
  username: string,
  email: string,
  password: string,
  confirmPassword: string
) {
  if (!env.ENABLE_PUBLIC_REGISTRATION) throw new ForbiddenException();
  assertPasswordPolicy(password);
  if (password !== confirmPassword) {
    throw new ParamsException(BIZ_CODE.AUTH_PASSWORD_MISMATCH);
  }

  const db = await getDb();
  const hashedPassword = await bcrypt.hash(password, PASSWORD_HASH_ROUNDS);
  try {
    return await db.transaction(async tx => {
      const [commonRole] = await tx
        .select({ id: sysRoles.id })
        .from(sysRoles)
        .where(and(eq(sysRoles.code, "common"), eq(sysRoles.status, 1)))
        .limit(1)
        .for("share");
      if (!commonRole) {
        throw new ServiceUnavailableException();
      }
      const [result] = await tx.insert(sysUsers).values({
        username,
        email,
        password: hashedPassword,
        status: 1
      } as typeof sysUsers.$inferInsert);
      const userId = Number(result.insertId);
      await tx.insert(sysUserRoles).values({ userId, roleId: commonRole.id });
      return { id: userId };
    });
  } catch (cause) {
    // Drizzle wraps the driver's duplicate-key error in a query error.
    const driverError = cause instanceof Error && cause.cause ? cause.cause : cause;
    if (
      typeof driverError === "object" &&
      driverError !== null &&
      "code" in driverError &&
      driverError.code === "ER_DUP_ENTRY"
    ) {
      throw new ApiException(BIZ_CODE.USER_EXISTS, 409);
    }
    throw cause;
  }
}

async function renewToken(token: string, request: Request) {
  if (!token) {
    throw new ParamsException();
  }

  const oldCredential = await getUserCredentialByRefreshToken(token);
  if (!oldCredential || oldCredential.accessToken === token) {
    throw new UnauthorizedException();
  }

  const auth = await getAuth(request);
  const session = await auth.api.getSession({
    headers: new Headers({ Authorization: `Bearer ${oldCredential.accessToken}` })
  });
  if (!session || Number(session.user.legacyUserId) !== oldCredential.userId) {
    throw new UnauthorizedException();
  }

  const db = await getDb();
  const [user] = await db
    .select({ status: sysUsers.status })
    .from(sysUsers)
    .where(eq(sysUsers.id, oldCredential.userId))
    .limit(1);
  if (!user || user.status !== 1) throw new UnauthorizedException();

  const nextRefreshToken = randomBytes(32).toString("base64url");
  const replaced = await replaceUserCredential(oldCredential, {
    userId: oldCredential.userId,
    username: oldCredential.username,
    onlineUserId: oldCredential.onlineUserId,
    accessToken: oldCredential.accessToken,
    refreshToken: nextRefreshToken
  });
  if (!replaced) {
    throw new ServiceUnavailableException();
  }

  return {
    accessToken: oldCredential.accessToken,
    refreshToken: nextRefreshToken,
    expires: formatExpires(new Date(Date.now() + ACCESS_TOKEN_TTL_SECONDS * 1000))
  };
}

/** 认证依赖失败保持可重试语义，不将未知基础设施错误解释为凭证失效。 */
async function runAuthOperation<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (cause) {
    if (cause instanceof ApiException) throw cause;
    throw new ServiceUnavailableException(undefined, cause);
  }
}

/** 校验登录信息并创建可撤销会话。 */
export function login(...args: Parameters<typeof createLogin>) {
  return runAuthOperation(() => createLogin(...args));
}

/** 注册用户，基础设施失败不暴露内部信息。 */
export function register(...args: Parameters<typeof createRegistration>) {
  return runAuthOperation(() => createRegistration(...args));
}

/** 刷新访问凭证，明确失效与暂时不可用分别返回 401 与 503。 */
export function refreshToken(...args: Parameters<typeof renewToken>) {
  return runAuthOperation(() => renewToken(...args));
}
