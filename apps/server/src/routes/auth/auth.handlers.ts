import { createHash } from "node:crypto";
import { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import {
  checkRateLimit,
  getRefreshTokenTtlSeconds,
} from "@hono-elplus-admin/redis";
import { getAuth } from "../../auth";
import {
  LEGACY_REFRESH_TOKEN_COOKIE_PATH,
  RATE_LIMITS,
  REFRESH_TOKEN_COOKIE_NAME,
  REFRESH_TOKEN_COOKIE_PATH,
} from "../../common/constants";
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

export {
  REFRESH_TOKEN_COOKIE_NAME,
  REFRESH_TOKEN_COOKIE_PATH,
  LEGACY_REFRESH_TOKEN_COOKIE_PATH,
};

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

route.use("/auth/sessions/two-factor", async (c, next) => {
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
      RATE_LIMITS.login.ipMax,
      RATE_LIMITS.login.windowSeconds,
    ),
    checkRateLimit(
      "login",
      `${rateLimitIp}:${normalizedUsername}`,
      RATE_LIMITS.login.ipAccountMax,
      RATE_LIMITS.login.windowSeconds,
    ),
  ]);

  const resetAt =
    Math.floor(Date.now() / 1000) + RATE_LIMITS.login.windowSeconds;
  c.header("X-RateLimit-Limit", String(RATE_LIMITS.login.ipAccountMax));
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
    RATE_LIMITS.login.accountMax,
    RATE_LIMITS.login.windowSeconds,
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

  const result = await authService.login(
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
  c.header("Cache-Control", "no-store");
  if (result.requiresTwoFactor) {
    return c.json(
      {
        data: result.setupRequired
          ? {
              requiresTwoFactor: true as const,
              setupRequired: true,
              challengeToken: result.challengeToken,
              expiresIn: result.expiresIn,
              secret: result.secret,
              otpauthUrl: result.otpauthUrl,
              issuer: result.issuer,
              accountName: result.accountName,
            }
          : {
              requiresTwoFactor: true as const,
              setupRequired: false,
              challengeToken: result.challengeToken,
              expiresIn: result.expiresIn,
            },
      },
      200,
    );
  }
  setRefreshTokenCookie(c, result.session.refreshToken);
  c.header("Location", "/api/v1/auth/sessions/current");
  return c.json({ data: result.session }, 201);
});

route.openapi(routes.verifyTwoFactorSession, async (c) => {
  const body = c.req.valid("json");
  const rateLimitIp = getRateLimitIp(c);
  const clientIp = getClientIp(c);
  const challengeKey = createHash("sha256")
    .update(body.challengeToken)
    .digest("hex")
    .slice(0, 32);

  const [ipRate, challengeRate] = await Promise.all([
    checkRateLimit(
      "two-factor-verify-ip",
      rateLimitIp,
      RATE_LIMITS.twoFactorVerify.ipMax,
      RATE_LIMITS.twoFactorVerify.windowSeconds,
    ),
    checkRateLimit(
      "two-factor-verify-challenge",
      challengeKey,
      RATE_LIMITS.twoFactorVerify.challengeMax,
      RATE_LIMITS.twoFactorVerify.windowSeconds,
    ),
  ]);

  const resetAt =
    Math.floor(Date.now() / 1000) + RATE_LIMITS.twoFactorVerify.windowSeconds;
  c.header(
    "X-RateLimit-Limit",
    String(RATE_LIMITS.twoFactorVerify.challengeMax),
  );
  c.header(
    "X-RateLimit-Remaining",
    String(Math.min(ipRate.remaining, challengeRate.remaining)),
  );
  c.header("X-RateLimit-Reset", String(resetAt));

  if (!ipRate.allowed || !challengeRate.allowed) {
    throw new TooManyRequestsException(
      "Too many two-factor verification attempts, please try again later",
    );
  }

  const authHeader = c.req.header("Authorization") || "";
  const priorAccessToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim() || undefined
    : undefined;
  const priorRefreshToken =
    getCookie(c, REFRESH_TOKEN_COOKIE_NAME)?.trim() || undefined;

  const data = await authService.completeTwoFactorLogin(
    body.challengeToken,
    body.twoFactorCode,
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
    RATE_LIMITS.register.ipMax,
    RATE_LIMITS.register.windowSeconds,
  );
  const resetAt =
    Math.floor(Date.now() / 1000) + RATE_LIMITS.register.windowSeconds;
  c.header("X-RateLimit-Limit", String(RATE_LIMITS.register.ipMax));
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
    RATE_LIMITS.refresh.ipMax,
    RATE_LIMITS.refresh.windowSeconds,
  );
  const resetAt =
    Math.floor(Date.now() / 1000) + RATE_LIMITS.refresh.windowSeconds;
  c.header("X-RateLimit-Limit", String(RATE_LIMITS.refresh.ipMax));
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
