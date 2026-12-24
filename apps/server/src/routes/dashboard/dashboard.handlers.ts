import { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { checkRateLimit } from "@hono-elplus-admin/redis";
import { TooManyRequestsException } from "../../common/exception";
import { validatorParamsHook } from "../../common/validator";
import { getAuthenticatedUser } from "../../middlewares/auth";
import * as authService from "../../service/auth.service";
import * as dashboardService from "../../service/dashboard.service";
import { getRateLimitIp } from "../../service/ip.service";
import * as userService from "../../service/user.service";
import { clearRefreshTokenCookie } from "../auth/auth.handlers";
import * as routes from "./dashboard.routes";

const PROFILE_PASSWORD_USER_RATE_LIMIT = 10;
const PROFILE_PASSWORD_IP_RATE_LIMIT = 30;
const PROFILE_PASSWORD_RATE_WINDOW_SECONDS = 5 * 60;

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
      PROFILE_PASSWORD_USER_RATE_LIMIT,
      PROFILE_PASSWORD_RATE_WINDOW_SECONDS,
    ),
    checkRateLimit(
      "profile-password-ip",
      rateLimitIp,
      PROFILE_PASSWORD_IP_RATE_LIMIT,
      PROFILE_PASSWORD_RATE_WINDOW_SECONDS,
    ),
  ]);

  const resetAt =
    Math.floor(Date.now() / 1000) + PROFILE_PASSWORD_RATE_WINDOW_SECONDS;
  c.header("X-RateLimit-Limit", String(PROFILE_PASSWORD_USER_RATE_LIMIT));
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
