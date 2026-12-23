import { randomBytes } from "node:crypto";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { checkRateLimit } from "@hono-elplus-admin/redis";
import { apiReference } from "@scalar/hono-api-reference";
import { getRateLimitIp } from "../service/ip.service";
import {
  clearDocsSessionCookie,
  isDocsRequestAuthenticated,
  renderDocsLoginPage,
  resolveDocsAuthConfig,
  setDocsSessionCookie,
  verifyDocsCredentials,
} from "./docs-auth";

const DOCS_LOGIN_RATE_LIMIT = 15;
const DOCS_LOGIN_WINDOW_SECONDS = 5 * 60;

function wantsJsonResponse(acceptHeader: string | undefined, contentType: string | undefined): boolean {
  if (contentType?.toLowerCase().includes("application/json")) {
    return true;
  }
  return Boolean(
    acceptHeader &&
      acceptHeader.includes("application/json") &&
      !acceptHeader.includes("text/html"),
  );
}

export function setupOpenapi(
  app: OpenAPIHono,
  title: string,
  version: string,
) {
  app.get("/docs/login", (c) => {
    const config = resolveDocsAuthConfig();
    c.header("Cache-Control", "no-store");
    if (!config.password) {
      return c.json(
        { code: 503, message: "API documentation password is not configured" },
        503,
      );
    }
    if (isDocsRequestAuthenticated(c, config)) {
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

    if (!config.password) {
      return c.json(
        { code: 503, message: "API documentation password is not configured" },
        503,
      );
    }

    const rate = await checkRateLimit(
      "docs-login",
      getRateLimitIp(c),
      DOCS_LOGIN_RATE_LIMIT,
      DOCS_LOGIN_WINDOW_SECONDS,
    );
    if (!rate.allowed) {
      if (isJson) {
        return c.json(
          { code: 429, message: "Too many sign-in attempts, please try again later" },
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

    let username = "";
    let password = "";
    const contentType = c.req.header("content-type")?.toLowerCase() || "";
    try {
      if (contentType.includes("application/json")) {
        const body = (await c.req.json()) as {
          username?: unknown;
          password?: unknown;
        };
        username = typeof body?.username === "string" ? body.username : "";
        password = typeof body?.password === "string" ? body.password : "";
      } else {
        const form = await c.req.parseBody();
        username = typeof form.username === "string" ? form.username : "";
        password = typeof form.password === "string" ? form.password : "";
      }
    } catch {
      return c.json({ code: 400, message: "Invalid request payload" }, 400);
    }

    if (!verifyDocsCredentials(username, password, config)) {
      if (isJson) {
        return c.json(
          { code: 401, message: "Invalid documentation credentials" },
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
          username,
          errorMessage: "Invalid username or password",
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
    clearDocsSessionCookie(c);
    c.header("Cache-Control", "no-store");
    if (wantsJsonResponse(c.req.header("accept"), c.req.header("content-type"))) {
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
    if (!isDocsRequestAuthenticated(c, config)) {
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
    if (!isDocsRequestAuthenticated(c, config)) {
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
