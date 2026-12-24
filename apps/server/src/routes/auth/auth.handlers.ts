import { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import {
  checkRateLimit,
  getRefreshTokenTtlSeconds,
} from "@hono-elplus-admin/redis";
import { getAuth } from "../../auth";
import {
  assertValidCookieRequest,
  isHttpsRequest,
  resolveCorsOrigins,
} from "../../common/csrf";
import {
  BadRequestException,
  ForbiddenException,
  TooManyRequestsException,
} from "../../common/exception";
import { validatorParamsHook } from "../../common/validator";
import { getAuthenticatedUser } from "../../middlewares/auth";
import * as authService from "../../service/auth.service";
import { getClientIp, getRateLimitIp } from "../../service/ip.service";
import * as monitorService from "../../service/monitor.service";
import * as routes from "./auth.routes";

const LOGIN_IP_RATE_LIMIT = 60;
const LOGIN_IP_ACCOUNT_RATE_LIMIT = 10;
const LOGIN_ACCOUNT_RATE_LIMIT = 50;
const LOGIN_RATE_WINDOW_SECONDS = 5 * 60;
const REGISTER_RATE_LIMIT = 10;
const REGISTER_RATE_WINDOW_SECONDS = 15 * 60;
const REFRESH_RATE_LIMIT = 60;
const REFRESH_RATE_WINDOW_SECONDS = 5 * 60;

export const REFRESH_TOKEN_COOKIE_NAME = "pureadmin_refresh_token";
export const REFRESH_TOKEN_COOKIE_PATH = "/api/v1/auth";
export const LEGACY_REFRESH_TOKEN_COOKIE_PATH = "/api/v1/auth/tokens";

export function isPublicRegistrationAllowed(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.NODE_ENV === "production") {
    return env.ALLOW_PUBLIC_REGISTRATION === "true";
  }
  return env.ALLOW_PUBLIC_REGISTRATION !== "false";
}

function buildRefreshTokenCookieOptions(
  c: Context,
  env: NodeJS.ProcessEnv = process.env,
  path: string = REFRESH_TOKEN_COOKIE_PATH,
) {
  return {
    httpOnly: true,
    sameSite: "Strict" as const,
    secure: isHttpsRequest(c, env) || env.NODE_ENV === "production",
    path,
  };
}

export function setRefreshTokenCookie(
  c: Context,
  refreshToken: string,
  env: NodeJS.ProcessEnv = process.env,
): void {
  // Expire any legacy cookie scoped to /api/v1/auth/tokens so it cannot shadow /api/v1/auth
  deleteCookie(
    c,
    REFRESH_TOKEN_COOKIE_NAME,
    buildRefreshTokenCookieOptions(c, env, LEGACY_REFRESH_TOKEN_COOKIE_PATH),
  );
  setCookie(c, REFRESH_TOKEN_COOKIE_NAME, refreshToken, {
    ...buildRefreshTokenCookieOptions(c, env, REFRESH_TOKEN_COOKIE_PATH),
    maxAge: getRefreshTokenTtlSeconds(),
  });
}

export function clearRefreshTokenCookie(
  c: Context,
  env: NodeJS.ProcessEnv = process.env,
): void {
  deleteCookie(
    c,
    REFRESH_TOKEN_COOKIE_NAME,
    buildRefreshTokenCookieOptions(c, env, REFRESH_TOKEN_COOKIE_PATH),
  );
  deleteCookie(
    c,
    REFRESH_TOKEN_COOKIE_NAME,
    buildRefreshTokenCookieOptions(c, env, LEGACY_REFRESH_TOKEN_COOKIE_PATH),
  );
}

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c),
});

route.use("/auth/sessions", async (c, next) => {
  if (c.req.method === "POST") {
    assertValidCookieRequest(c, {
      requireJsonContentType: true,
      allowedOrigins: resolveCorsOrigins(),
      allowSameSite: true,
    });
  }
  await next();
});

route.openapi(routes.createSession, async (c) => {
  const body = c.req.valid("json");
  const rateLimitIp = getRateLimitIp(c);
  const clientIp = getClientIp(c);
  const normalizedUsername = body.username.trim().toLowerCase();

  // Enforce per-IP spray limit and per-IP+account limit BEFORE incrementing the
  // global account budget so a single attacker IP cannot lock out another user.
  const [ipRate, ipAccountRate] = await Promise.all([
    checkRateLimit(
      "login-ip",
      rateLimitIp,
      LOGIN_IP_RATE_LIMIT,
      LOGIN_RATE_WINDOW_SECONDS,
    ),
    checkRateLimit(
      "login",
      `${rateLimitIp}:${normalizedUsername}`,
      LOGIN_IP_ACCOUNT_RATE_LIMIT,
      LOGIN_RATE_WINDOW_SECONDS,
    ),
  ]);

  const resetAt = Math.floor(Date.now() / 1000) + LOGIN_RATE_WINDOW_SECONDS;
  c.header("X-RateLimit-Limit", String(LOGIN_IP_ACCOUNT_RATE_LIMIT));
  c.header("X-RateLimit-Reset", String(resetAt));

  if (!ipRate.allowed || !ipAccountRate.allowed) {
    c.header(
      "X-RateLimit-Remaining",
      String(Math.min(ipRate.remaining, ipAccountRate.remaining)),
    );
    throw new TooManyRequestsException(
      "Too many sign-in attempts, please try again later",
    );
  }

  const accountRate = await checkRateLimit(
    "login-account",
    normalizedUsername,
    LOGIN_ACCOUNT_RATE_LIMIT,
    LOGIN_RATE_WINDOW_SECONDS,
  );
  c.header(
    "X-RateLimit-Remaining",
    String(
      Math.min(ipRate.remaining, ipAccountRate.remaining, accountRate.remaining),
    ),
  );
  if (!accountRate.allowed) {
    throw new TooManyRequestsException(
      "Too many sign-in attempts, please try again later",
    );
  }

  const authHeader = c.req.header("Authorization") || "";
  const priorAccessToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim() || undefined
    : undefined;
  const priorRefreshToken =
    getCookie(c, REFRESH_TOKEN_COOKIE_NAME)?.trim() || undefined;

  const data = await authService.login(
    body.username,
    body.password,
    c.req.raw,
    {
      ip: clientIp,
      ua: c.req.header("user-agent") || "",
      priorRefreshToken,
      priorAccessToken,
    },
  );
  setRefreshTokenCookie(c, data.refreshToken);
  c.header("Cache-Control", "no-store");
  c.header("Location", "/api/v1/auth/sessions/current");
  return c.json({ data }, 201);
});

route.openapi(routes.createRegistration, async (c) => {
  if (!isPublicRegistrationAllowed()) {
    throw new ForbiddenException("Public registration is disabled");
  }

  const body = c.req.valid("json");
  const rateLimitIp = getRateLimitIp(c);
  const rate = await checkRateLimit(
    "register",
    rateLimitIp,
    REGISTER_RATE_LIMIT,
    REGISTER_RATE_WINDOW_SECONDS,
  );
  const resetAt = Math.floor(Date.now() / 1000) + REGISTER_RATE_WINDOW_SECONDS;
  c.header("X-RateLimit-Limit", String(REGISTER_RATE_LIMIT));
  c.header("X-RateLimit-Remaining", String(rate.remaining));
  c.header("X-RateLimit-Reset", String(resetAt));
  if (!rate.allowed) {
    throw new TooManyRequestsException(
      "Too many registration attempts, please try again later",
    );
  }

  const data = await authService.register(
    body.username,
    body.email,
    body.password,
    body.confirmPassword,
  );
  c.header("Cache-Control", "no-store");
  c.header("Location", `/api/v1/users/${data.id}`);
  return c.json({ data }, 201);
});

route.openapi(routes.refreshToken, async (c) => {
  const body = c.req.valid("json");
  const cookieToken = getCookie(c, REFRESH_TOKEN_COOKIE_NAME)?.trim() || "";
  if (!body.refreshToken && cookieToken) {
    assertValidCookieRequest(c, {
      requireJsonContentType: true,
      allowedOrigins: resolveCorsOrigins(),
      allowSameSite: true,
    });
  }

  const rateLimitIp = getRateLimitIp(c);
  const rate = await checkRateLimit(
    "refresh",
    rateLimitIp,
    REFRESH_RATE_LIMIT,
    REFRESH_RATE_WINDOW_SECONDS,
  );
  const resetAt = Math.floor(Date.now() / 1000) + REFRESH_RATE_WINDOW_SECONDS;
  c.header("X-RateLimit-Limit", String(REFRESH_RATE_LIMIT));
  c.header("X-RateLimit-Remaining", String(rate.remaining));
  c.header("X-RateLimit-Reset", String(resetAt));
  if (!rate.allowed) {
    throw new TooManyRequestsException(
      "Too many token refresh attempts, please try again later",
    );
  }

  const token = body.refreshToken || cookieToken;
  if (!token) {
    throw new BadRequestException("Refresh token is required");
  }

  const data = await authService.refreshToken(token, c.req.raw, {
    ip: getClientIp(c),
    ua: c.req.header("user-agent") || "",
  });
  setRefreshTokenCookie(c, data.refreshToken);
  c.header("Cache-Control", "no-store");
  return c.json({ data }, 200);
});

route.openapi(routes.deleteCurrentSession, async (c) => {
  const user = getAuthenticatedUser(c);
  const authHeader = c.req.header("Authorization") || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  try {
    if (token) {
      const auth = await getAuth(c.req.raw);
      await auth.api.signOut({
        headers: new Headers({
          Authorization: `Bearer ${token}`,
        }),
      });
    }
  } catch {
    /* always ensure session & online-user cleanup runs below */
  } finally {
    await monitorService.logoutCurrentSession(token, {
      userId: user.userId,
      sessionId: user.sessionId,
    });
    clearRefreshTokenCookie(c);
    c.header("Cache-Control", "no-store");
  }
  return c.body(null, 204);
});
