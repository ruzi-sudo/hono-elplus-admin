import { OpenAPIHono } from "@hono/zod-openapi";
import { checkRateLimit } from "@hono-elplus-admin/redis";
import { getAuth } from "../../auth";
import { TooManyRequestsException } from "../../common/exception";
import { validatorParamsHook } from "../../common/validator";
import { getAuthenticatedUser } from "../../middlewares/auth";
import * as authService from "../../service/auth.service";
import { getClientIp } from "../../service/ip.service";
import * as monitorService from "../../service/monitor.service";
import * as routes from "./auth.routes";

const LOGIN_RATE_LIMIT = 20;
const LOGIN_RATE_WINDOW_SECONDS = 5 * 60;
const REGISTER_RATE_LIMIT = 10;
const REGISTER_RATE_WINDOW_SECONDS = 15 * 60;
const REFRESH_RATE_LIMIT = 60;
const REFRESH_RATE_WINDOW_SECONDS = 5 * 60;

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c),
});

route.openapi(routes.createSession, async (c) => {
  const body = c.req.valid("json");
  const ip = getClientIp(c);
  const rate = await checkRateLimit(
    "login",
    `${ip}:${body.username.trim().toLowerCase()}`,
    LOGIN_RATE_LIMIT,
    LOGIN_RATE_WINDOW_SECONDS,
  );
  const resetAt = Math.floor(Date.now() / 1000) + LOGIN_RATE_WINDOW_SECONDS;
  c.header("X-RateLimit-Limit", String(LOGIN_RATE_LIMIT));
  c.header("X-RateLimit-Remaining", String(rate.remaining));
  c.header("X-RateLimit-Reset", String(resetAt));
  if (!rate.allowed) {
    throw new TooManyRequestsException(
      "Too many sign-in attempts, please try again later",
    );
  }

  const data = await authService.login(
    body.username,
    body.password,
    c.req.raw,
    {
      ip,
      ua: c.req.header("user-agent") || "",
    },
  );
  c.header("Location", "/api/v1/auth/sessions/current");
  return c.json({ data }, 201);
});

route.openapi(routes.createRegistration, async (c) => {
  const body = c.req.valid("json");
  const ip = getClientIp(c);
  const rate = await checkRateLimit(
    "register",
    ip,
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
  c.header("Location", `/api/v1/users/${data.id}`);
  return c.json({ data }, 201);
});

route.openapi(routes.refreshToken, async (c) => {
  const body = c.req.valid("json");
  const ip = getClientIp(c);
  const rate = await checkRateLimit(
    "refresh",
    ip,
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

  const data = await authService.refreshToken(body.refreshToken, c.req.raw);
  return c.json({ data }, 200);
});

route.openapi(routes.deleteCurrentSession, async (c) => {
  getAuthenticatedUser(c);
  const auth = await getAuth(c.req.raw);
  await auth.api.signOut({ headers: c.req.raw.headers });
  const authHeader = c.req.header("Authorization") || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  await monitorService.logoutCurrentSession(token);
  return c.body(null, 204);
});
