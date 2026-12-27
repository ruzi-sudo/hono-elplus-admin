import { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { checkRateLimit } from "@hono-elplus-admin/redis";
import { RATE_LIMITS } from "../../common/constants";
import { TooManyRequestsException } from "../../common/exception";
import { validatorParamsHook } from "../../common/validator";
import { getAuthenticatedUser } from "../../middlewares/auth";
import * as authService from "../../service/auth.service";
import * as dashboardService from "../../service/dashboard.service";
import { getRateLimitIp } from "../../service/ip.service";
import * as twoFactorService from "../../service/two-factor.service";
import * as userService from "../../service/user.service";
import { clearRefreshTokenCookie } from "../auth/auth.handlers";
import * as routes from "./dashboard.routes";

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c),
});

route.openapi(routes.listDashboardCards, async (c) => {
  const data = dashboardService.listDashboardCards();
  return c.json({ data }, 200);
});

route.openapi(routes.listMapPoints, async (c) => {
  const data = dashboardService.listMapPoints();
  return c.json({ data }, 200);
});

route.openapi(routes.getProfile, async (c) => {
  const user = getAuthenticatedUser(c);
  const data = await dashboardService.getProfile(user.userId);
  return c.json({ data }, 200);
});

route.openapi(routes.updateProfile, async (c) => {
  const user = getAuthenticatedUser(c);
  const body = c.req.valid("json");
  await userService.updateUser({
    id: user.userId,
    username: body.username,
    email: body.email,
    remark: body.remark,
  });
  const data = await dashboardService.getProfile(user.userId);
  return c.json({ data }, 200);
});

export async function enforceProfilePasswordRateLimit(
  c: Context,
  userId: number,
): Promise<void> {
  const rateLimitIp = getRateLimitIp(c);

  const [userRate, ipRate] = await Promise.all([
    checkRateLimit(
      "profile-password-user",
      String(userId),
      RATE_LIMITS.profilePassword.userMax,
      RATE_LIMITS.profilePassword.windowSeconds,
    ),
    checkRateLimit(
      "profile-password-ip",
      rateLimitIp,
      RATE_LIMITS.profilePassword.ipMax,
      RATE_LIMITS.profilePassword.windowSeconds,
    ),
  ]);

  const resetAt =
    Math.floor(Date.now() / 1000) + RATE_LIMITS.profilePassword.windowSeconds;
  c.header("X-RateLimit-Limit", String(RATE_LIMITS.profilePassword.userMax));
  c.header(
    "X-RateLimit-Remaining",
    String(Math.min(userRate.remaining, ipRate.remaining)),
  );
  c.header("X-RateLimit-Reset", String(resetAt));

  if (!userRate.allowed || !ipRate.allowed) {
    throw new TooManyRequestsException(
      "Too many password change attempts, please try again later",
    );
  }
}

route.openapi(routes.changeProfilePassword, async (c) => {
  const user = getAuthenticatedUser(c);
  const body = c.req.valid("json");
  await enforceProfilePasswordRateLimit(c, user.userId);
  await authService.changeOwnPassword(
    user.userId,
    body.currentPassword,
    body.password,
  );
  clearRefreshTokenCookie(c);
  c.header("Cache-Control", "no-store");
  return c.body(null, 204);
});

async function enforceTwoFactorManageRateLimit(
  c: Context,
  userId: number,
): Promise<void> {
  const rateLimitIp = getRateLimitIp(c);
  const [userRate, ipRate] = await Promise.all([
    checkRateLimit(
      "profile-2fa-user",
      String(userId),
      RATE_LIMITS.twoFactorManage.userMax,
      RATE_LIMITS.twoFactorManage.windowSeconds,
    ),
    checkRateLimit(
      "profile-2fa-ip",
      rateLimitIp,
      RATE_LIMITS.twoFactorManage.ipMax,
      RATE_LIMITS.twoFactorManage.windowSeconds,
    ),
  ]);

  const resetAt =
    Math.floor(Date.now() / 1000) + RATE_LIMITS.twoFactorManage.windowSeconds;
  c.header("X-RateLimit-Limit", String(RATE_LIMITS.twoFactorManage.userMax));
  c.header(
    "X-RateLimit-Remaining",
    String(Math.min(userRate.remaining, ipRate.remaining)),
  );
  c.header("X-RateLimit-Reset", String(resetAt));

  if (!userRate.allowed || !ipRate.allowed) {
    throw new TooManyRequestsException(
      "Too many two-factor configuration attempts, please try again later",
    );
  }
}

route.openapi(routes.getProfileTwoFactor, async (c) => {
  const user = getAuthenticatedUser(c);
  const data = await twoFactorService.getUserTwoFactorStatus(user.userId);
  c.header("Cache-Control", "no-store");
  return c.json({ data }, 200);
});

route.openapi(routes.setupProfileTwoFactor, async (c) => {
  const user = getAuthenticatedUser(c);
  const body = c.req.valid("json");
  await enforceTwoFactorManageRateLimit(c, user.userId);
  const data = await twoFactorService.setupUserTwoFactor(
    user.userId,
    body.currentPassword,
  );
  c.header("Cache-Control", "no-store");
  return c.json({ data }, 200);
});

route.openapi(routes.enableProfileTwoFactor, async (c) => {
  const user = getAuthenticatedUser(c);
  const body = c.req.valid("json");
  await enforceTwoFactorManageRateLimit(c, user.userId);
  const data = await twoFactorService.enableUserTwoFactor(
    user.userId,
    body.totpCode,
  );
  c.header("Cache-Control", "no-store");
  return c.json({ data }, 200);
});

route.openapi(routes.disableProfileTwoFactor, async (c) => {
  const user = getAuthenticatedUser(c);
  const body = c.req.valid("json");
  await enforceTwoFactorManageRateLimit(c, user.userId);
  await twoFactorService.disableUserTwoFactor(
    user.userId,
    body.currentPassword,
    body.twoFactorCode,
  );
  c.header("Cache-Control", "no-store");
  return c.body(null, 204);
});

route.openapi(routes.regenerateProfileRecoveryCodes, async (c) => {
  const user = getAuthenticatedUser(c);
  const body = c.req.valid("json");
  await enforceTwoFactorManageRateLimit(c, user.userId);
  const data = await twoFactorService.regenerateUserBackupCodes(
    user.userId,
    body.currentPassword,
    body.totpCode,
  );
  c.header("Cache-Control", "no-store");
  return c.json({ data }, 200);
});
