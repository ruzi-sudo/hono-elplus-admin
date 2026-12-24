import { randomBytes } from "node:crypto";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { checkRateLimit } from "@hono-elplus-admin/redis";
import { apiReference } from "@scalar/hono-api-reference";
import { getRateLimitIp } from "../service/ip.service";
import { assertValidCookieRequest, resolveCorsOrigins } from "./csrf";
import {
  clearDocsSessionCookie,
  DOCS_SESSION_COOKIE_NAME,
  renderDocsLoginPage,
  resolveDocsAuthConfig,
  setDocsSessionCookie,
  verifyBasicAuthHeader,
  verifyDocsCredentials,
  verifyDocsSessionToken,
  type DocsAuthConfig,
} from "./docs-auth";

const DOCS_LOGIN_RATE_LIMIT = 15;
const DOCS_LOGIN_GLOBAL_RATE_LIMIT = 50;
const DOCS_LOGIN_WINDOW_SECONDS = 5 * 60;

function wantsJsonResponse(
  acceptHeader: string | undefined,
  contentType: string | undefined,
): boolean {
  if (contentType?.toLowerCase().includes("application/json")) {
    return true;
  }
  return Boolean(
    acceptHeader &&
      acceptHeader.includes("application/json") &&
      !acceptHeader.includes("text/html"),
  );
}

async function checkDocsAuthRateLimit(c: Context): Promise<{
  allowed: boolean;
}> {
  const ipRate = await checkRateLimit(
    "docs-login",
    getRateLimitIp(c),
    DOCS_LOGIN_RATE_LIMIT,
    DOCS_LOGIN_WINDOW_SECONDS,
  );
  if (!ipRate.allowed) {
    return { allowed: false };
  }

  const globalRate = await checkRateLimit(
    "docs-login-global",
    "global",
    DOCS_LOGIN_GLOBAL_RATE_LIMIT,
    DOCS_LOGIN_WINDOW_SECONDS,
  );
  return { allowed: globalRate.allowed };
}

async function authenticateDocsAccess(
  c: Context,
  config: DocsAuthConfig,
): Promise<"authenticated" | "unauthenticated" | "rate_limited"> {
  if (!config.password) return "unauthenticated";

  const sessionCookie = getCookie(c, DOCS_SESSION_COOKIE_NAME);
  if (verifyDocsSessionToken(sessionCookie, config)) {
    return "authenticated";
  }

  const authHeader = c.req.header("Authorization");
  if (!authHeader) {
    return "unauthenticated";
  }

  const rate = await checkDocsAuthRateLimit(c);
  if (!rate.allowed) {
    return "rate_limited";
  }

  return verifyBasicAuthHeader(authHeader, config)
    ? "authenticated"
    : "unauthenticated";
}

export function setupOpenapi(
  app: OpenAPIHono,
  title: string,
  version: string,
) {
  app.get("/docs/login", async (c) => {
    const config = resolveDocsAuthConfig();
    c.header("Cache-Control", "no-store");
    if (!config.password) {
      return c.json(
        { code: 503, message: "API documentation password is not configured" },
        503,
      );
    }
    const authState = await authenticateDocsAccess(c, config);
    if (authState === "rate_limited") {
      return c.json(
        {
          code: 429,
          message: "Too many sign-in attempts, please try again later",
        },
        429,
      );
    }
    if (authState === "authenticated") {
      return c.redirect("/api/v1/docs", 302);
    }
    const nonce = randomBytes(16).toString("base64");
    c.header(
      "Content-Security-Policy",
      `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
    );
    return c.html(renderDocsLoginPage({ title, nonce }), 200);
  });

  app.post("/docs/login", async (c) => {
    const config = resolveDocsAuthConfig();
    c.header("Cache-Control", "no-store");
    const isJson = wantsJsonResponse(
      c.req.header("accept"),
      c.req.header("content-type"),
    );

    assertValidCookieRequest(c, {
      allowSameSite: false,
      allowedOrigins: isJson ? resolveCorsOrigins() : [],
    });

    if (!config.password) {
      return c.json(
        { code: 503, message: "API documentation password is not configured" },
        503,
      );
    }

    const rate = await checkDocsAuthRateLimit(c);
    if (!rate.allowed) {
      if (isJson) {
        return c.json(
          {
            code: 429,
            message: "Too many sign-in attempts, please try again later",
          },
          429,
        );
      }
      const nonce = randomBytes(16).toString("base64");
      c.header(
        "Content-Security-Policy",
        `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
      );
      return c.html(
        renderDocsLoginPage({
          title,
          errorMessage: "Too many sign-in attempts, please try again later",
          nonce,
        }),
        429,
      );
    }

    let password = "";
    const contentType = c.req.header("content-type")?.toLowerCase() || "";
    try {
      if (contentType.includes("application/json")) {
        const body = (await c.req.json()) as {
          password?: unknown;
        };
        password = typeof body?.password === "string" ? body.password : "";
      } else {
        const form = await c.req.parseBody();
        password = typeof form.password === "string" ? form.password : "";
      }
    } catch {
      return c.json({ code: 400, message: "Invalid request payload" }, 400);
    }

    if (!verifyDocsCredentials(password, config)) {
      if (isJson) {
        return c.json(
          { code: 401, message: "Invalid documentation password" },
          401,
        );
      }
      const nonce = randomBytes(16).toString("base64");
      c.header(
        "Content-Security-Policy",
        `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
      );
      return c.html(
        renderDocsLoginPage({
          title,
          errorMessage: "Invalid password",
          nonce,
        }),
        401,
      );
    }

    setDocsSessionCookie(c, config);
    if (isJson) {
      return c.json({ data: { authenticated: true } }, 200);
    }
    return c.redirect("/api/v1/docs", 303);
  });

  app.post("/docs/logout", (c) => {
    const isJson = wantsJsonResponse(
      c.req.header("accept"),
      c.req.header("content-type"),
    );
    assertValidCookieRequest(c, {
      allowSameSite: false,
      allowedOrigins: isJson ? resolveCorsOrigins() : [],
    });
    clearDocsSessionCookie(c);
    c.header("Cache-Control", "no-store");
    if (isJson) {
      return c.body(null, 204);
    }
    return c.redirect("/api/v1/docs/login", 303);
  });

  app.use("/docs/openapi.json", async (c, next) => {
    const config = resolveDocsAuthConfig();
    c.header("Cache-Control", "private, no-store");
    if (!config.password) {
      return c.json(
        { code: 503, message: "API documentation password is not configured" },
        503,
      );
    }
    const authState = await authenticateDocsAccess(c, config);
    if (authState === "rate_limited") {
      return c.json(
        {
          code: 429,
          message: "Too many sign-in attempts, please try again later",
        },
        429,
      );
    }
    if (authState !== "authenticated") {
      return c.json({ code: 401, message: "Authentication required" }, 401);
    }
    if (c.req.query("download") === "1") {
      c.header("Content-Disposition", 'attachment; filename="openapi.json"');
    }
    await next();
  });

  app.doc31("/docs/openapi.json", () => ({
    openapi: "3.1.0",
    info: {
      title,
      version,
      description: "PureAdmin RESTful Management API",
    },
    servers: [{ url: "/", description: "Current server" }],
  }));

  app.use("/docs", async (c, next) => {
    const config = resolveDocsAuthConfig();
    c.header("Cache-Control", "private, no-store");
    if (!config.password) {
      return c.json(
        { code: 503, message: "API documentation password is not configured" },
        503,
      );
    }
    const authState = await authenticateDocsAccess(c, config);
    if (authState === "rate_limited") {
      return c.json(
        {
          code: 429,
          message: "Too many sign-in attempts, please try again later",
        },
        429,
      );
    }
    if (authState !== "authenticated") {
      return c.redirect("/api/v1/docs/login", 302);
    }
    await next();
  });

  app.get(
    "/docs",
    apiReference({
      theme: "solarized",
      spec: {
        url: "/api/v1/docs/openapi.json",
      },
      defaultHttpClient: {
        targetKey: "js",
        clientKey: "fetch",
      },
    }),
  );
}
