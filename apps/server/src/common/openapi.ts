import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context, Next } from "hono";
import { getCookie } from "hono/cookie";
import { checkRateLimit } from "@hono-elplus-admin/redis";
import { Scalar } from "@scalar/hono-api-reference";
import { getRateLimitIp } from "../service/ip.service";
import {
  API_DOC_SLUG,
  API_DOC_SUFFIX,
  BEARER_SECURITY_SCHEME_NAME,
  DEFAULT_SCALAR_CDN_URL,
  DOCS_COOKIE_PATH,
  RATE_LIMITS,
} from "./constants";
import { assertValidCookieRequest, resolveCorsOrigins } from "./csrf";
import {
  clearDocsSessionCookie,
  DOCS_SESSION_COOKIE_NAME,
  isApiDocsEnabled,
  renderDocsLoginPage,
  resolveDocsAuthConfig,
  setDocsSessionCookie,
  verifyBasicAuthHeader,
  verifyDocsCredentials,
  verifyDocsSessionToken,
  type DocsAuthConfig,
} from "./docs-auth";
import { buildLlmsTxt, resolveRequestOrigin } from "./llms";

const DOCS_DIR_URL = new URL("../../docs/", import.meta.url);
const OVERVIEW_DOC_URL = new URL("overview.md", DOCS_DIR_URL);
const AUTHENTICATION_DOC_URL = new URL("authentication.md", DOCS_DIR_URL);
const ERROR_HANDLE_DOC_URL = new URL("error-handle.md", DOCS_DIR_URL);
const LLMS_DOC_URL = new URL("llms.md", DOCS_DIR_URL);

const FALLBACK_OVERVIEW_DOC = `### 接入说明

本文档提供 PureAdmin RESTful Management API（OpenAPI 3.1）的完整接口规范。

##### 在线测试说明

请先调用 \`POST /api/v1/auth/sessions\` 获取 \`accessToken\`，再将其填入右侧「身份验证」的 \`BearerAuth\` 中发起在线调试。`;

export const ORDERED_API_TAGS = [
  "认证与会话",
  "用户管理",
  "角色管理",
  "接口权限管理",
  "菜单与路由",
  "系统监控与日志",
  "仪表盘与个人中心",
] as const;

const DOCUMENTED_API_TAG_SET: ReadonlySet<string> = new Set(ORDERED_API_TAGS);

const registeredOpenapiApps = new WeakSet<OpenAPIHono>();
const cachedOpenapiDocuments = new WeakMap<
  OpenAPIHono,
  Map<string, Record<string, unknown>>
>();

/**
 * 解析 Scalar 前端脚本地址：默认使用锁定版本的 jsDelivr 独立包，
 * 支持通过 `SCALAR_CDN_URL` 覆盖为同源路径（如 `/static/scalar.js`）或 HTTPS 地址。
 */
export function resolveScalarCdnUrl(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const custom = env.SCALAR_CDN_URL?.trim();
  if (!custom) return DEFAULT_SCALAR_CDN_URL;
  if (/^\/(?!\/)[^\s"'<>]+$/.test(custom)) {
    return custom;
  }
  try {
    const parsed = new URL(custom);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    /* fallback to pinned default */
  }
  return DEFAULT_SCALAR_CDN_URL;
}

export function buildDocsCspHeader(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'nonce-${nonce}'`,
    "style-src 'self' 'unsafe-inline' https://fonts.scalar.com",
    "font-src 'self' https://fonts.scalar.com data:",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export const SCALAR_CUSTOM_CSS = `
/* 移除聚焦指示器（黑色边框） */
*:focus {
  outline: none;
}

/* 自定义细滚动条样式（WebKit + Firefox） */
::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: rgba(136, 136, 136, 0.4);
  border-radius: 4px;
}
::-webkit-scrollbar-thumb:hover {
  background: rgba(136, 136, 136, 0.6);
}
* {
  scrollbar-width: thin;
  scrollbar-color: rgba(136, 136, 136, 0.4) transparent;
}
`;

export function loadDocFile(docPath: URL | string, fallback = ""): string {
  try {
    const content = readFileSync(docPath, "utf-8").trim();
    return content || fallback;
  } catch {
    return fallback;
  }
}

export function loadOverviewDoc(): string {
  return loadDocFile(OVERVIEW_DOC_URL, FALLBACK_OVERVIEW_DOC);
}

function resolveEnvironmentLabel(): string {
  return (process.env.NODE_ENV || "development").trim() || "development";
}

function buildInfoDescription(): string {
  const envLabel = resolveEnvironmentLabel();
  const intro = loadOverviewDoc();
  const authDoc = loadDocFile(AUTHENTICATION_DOC_URL);
  return [`> [!tip]\n> 当前环境: [**${envLabel}**]`, intro, authDoc]
    .filter(Boolean)
    .join("\n\n");
}

function registerOpenapiMetadata(app: OpenAPIHono): void {
  if (registeredOpenapiApps.has(app)) return;
  registeredOpenapiApps.add(app);

  app.openAPIRegistry.registerComponent(
    "securitySchemes",
    BEARER_SECURITY_SCHEME_NAME,
    {
      type: "http",
      scheme: "bearer",
      bearerFormat: "Opaque Session Token",
      description:
        "Better Auth 会话访问令牌，通过 POST /api/v1/auth/sessions 获取后在请求头中以 Authorization: Bearer <token> 传递",
    },
  );
}

const HTTP_METHOD_KEYS = new Set([
  "get",
  "post",
  "put",
  "patch",
  "delete",
  "head",
  "options",
  "trace",
]);

function normalizeOperationParameters(
  rawParams: unknown,
): unknown {
  if (!Array.isArray(rawParams)) return rawParams;
  return rawParams.map((rawParam) => {
    if (!rawParam || typeof rawParam !== "object") return rawParam;
    const param = rawParam as Record<string, unknown>;
    const schema =
      param.schema && typeof param.schema === "object"
        ? (param.schema as Record<string, unknown>)
        : null;
    if (!schema) return param;

    const hasDescription =
      typeof param.description === "string" && param.description.trim().length > 0;
    const schemaDescription =
      typeof schema.description === "string" && schema.description.trim().length > 0
        ? schema.description
        : undefined;
    const hasExample = param.example !== undefined;
    const schemaExample = schema.example;

    if (
      (hasDescription || !schemaDescription) &&
      (hasExample || schemaExample === undefined)
    ) {
      return param;
    }

    return {
      ...param,
      ...(!hasDescription && schemaDescription
        ? { description: schemaDescription }
        : {}),
      ...(!hasExample && schemaExample !== undefined
        ? { example: schemaExample }
        : {}),
    };
  });
}

function filterDocumentedPaths(
  rawPaths: Record<string, unknown> | undefined,
): Record<string, Record<string, unknown>> {
  const filtered: Record<string, Record<string, unknown>> = {};
  if (!rawPaths) return filtered;

  for (const [pathKey, rawPathItem] of Object.entries(rawPaths)) {
    if (!rawPathItem || typeof rawPathItem !== "object") continue;
    const nextItem: Record<string, unknown> = {};
    let hasAllowedOp = false;

    for (const [key, value] of Object.entries(
      rawPathItem as Record<string, unknown>,
    )) {
      if (!HTTP_METHOD_KEYS.has(key)) {
        nextItem[key] = value;
        continue;
      }
      if (!value || typeof value !== "object") continue;
      const op = value as Record<string, unknown>;
      const opTags = Array.isArray(op.tags)
        ? op.tags.filter((tag): tag is string => typeof tag === "string")
        : [];
      if (!opTags.some((tag) => DOCUMENTED_API_TAG_SET.has(tag))) {
        continue;
      }
      hasAllowedOp = true;
      nextItem[key] = Array.isArray(op.parameters)
        ? { ...op, parameters: normalizeOperationParameters(op.parameters) }
        : op;
    }

    if (hasAllowedOp) {
      filtered[pathKey] = nextItem;
    }
  }

  return filtered;
}

export function buildOpenapiDocument(
  app: OpenAPIHono,
  title: string,
  version: string,
): Record<string, unknown> {
  registerOpenapiMetadata(app);

  const envLabel = resolveEnvironmentLabel();
  const cacheKey = `${title}\0${version}\0${envLabel}`;
  let appCache = cachedOpenapiDocuments.get(app);
  const existing = appCache?.get(cacheKey);
  if (existing) {
    return existing;
  }

  const rawDocument = app.getOpenAPI31Document({
    openapi: "3.1.0",
    info: {
      title: `${title} · ${API_DOC_SUFFIX}`,
      version,
      description: buildInfoDescription(),
    },
    servers: [{ url: "/", description: "当前环境" }],
    security: [{ [BEARER_SECURITY_SCHEME_NAME]: [] }],
    tags: [
      ...ORDERED_API_TAGS.map((name) => ({ name })),
      {
        name: "错误处理",
        description: loadDocFile(ERROR_HANDLE_DOC_URL),
      },
      {
        name: "llms.txt",
        description: loadDocFile(LLMS_DOC_URL),
      },
    ],
  }) as unknown as Record<string, unknown>;

  const document: Record<string, unknown> = {
    ...rawDocument,
    paths: filterDocumentedPaths(
      rawDocument.paths as Record<string, unknown> | undefined,
    ),
  };

  if (!appCache) {
    appCache = new Map();
    cachedOpenapiDocuments.set(app, appCache);
  }
  appCache.set(cacheKey, document);
  return document;
}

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
    RATE_LIMITS.docsLogin.ipMax,
    RATE_LIMITS.docsLogin.windowSeconds,
  );
  if (!ipRate.allowed) {
    return { allowed: false };
  }

  const globalRate = await checkRateLimit(
    "docs-login-global",
    "global",
    RATE_LIMITS.docsLogin.globalMax,
    RATE_LIMITS.docsLogin.windowSeconds,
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
  registerOpenapiMetadata(app);
  const fullTitle = `${title} · ${API_DOC_SUFFIX}`;

  // 运行时实时校验 ENABLE_DOCS，关闭时统一返回标准 404，彻底隐藏内部 API 文档及 llms.txt 入口
  const ensureDocsEnabled = async (c: Context, next: Next) => {
    if (!isApiDocsEnabled()) {
      return c.json({ code: 404, message: "Not found" }, 404);
    }
    await next();
  };
  app.use("/docs", ensureDocsEnabled);
  app.use("/docs/*", ensureDocsEnabled);
  app.use("/llms.txt", ensureDocsEnabled);

  // 公开给 AI Agent 免密码访问的 llms.txt 入口（受 ENABLE_DOCS 开关控制）
  const serveLlmsTxt = (c: Context) => {
    const document = buildOpenapiDocument(app, title, version);
    const origin = resolveRequestOrigin(c);
    const body = buildLlmsTxt(document, origin);
    c.header("Content-Type", "text/plain; charset=utf-8");
    c.header("Access-Control-Allow-Origin", "*");
    c.header("Cache-Control", "public, max-age=60");
    return c.body(body, 200);
  };
  app.get("/docs/llms.txt", serveLlmsTxt);
  app.get("/docs/llm.txt", serveLlmsTxt);
  app.get("/llms.txt", serveLlmsTxt);

  // 文档密码登录页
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
      return c.redirect(DOCS_COOKIE_PATH, 302);
    }
    const nonce = randomBytes(16).toString("base64");
    c.header(
      "Content-Security-Policy",
      `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
    );
    return c.html(renderDocsLoginPage({ title: fullTitle, nonce }), 200);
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
          title: fullTitle,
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
          title: fullTitle,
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
    return c.redirect(DOCS_COOKIE_PATH, 303);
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
    return c.redirect(`${DOCS_COOKIE_PATH}/login`, 303);
  });

  // OpenAPI 3.1 JSON（保留单密码 / Basic Auth 保护，支持 ?download=1 下载）
  app.get("/docs/openapi.json", async (c) => {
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
    return c.json(buildOpenapiDocument(app, title, version), 200);
  });

  // Scalar 交互式文档界面（保留单密码 / Basic Auth 保护）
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
      return c.redirect(`${DOCS_COOKIE_PATH}/login`, 302);
    }
    await next();
  });

  app.get(
    "/docs",
    Scalar((c) => {
      const nonce = randomBytes(16).toString("base64");
      c.header("Content-Security-Policy", buildDocsCspHeader(nonce));
      return {
        url: `${DOCS_COOKIE_PATH}/openapi.json`,
        cdn: resolveScalarCdnUrl(),
        nonce,
        pageTitle: fullTitle,
        title: fullTitle,
        customCss: SCALAR_CUSTOM_CSS,
        localization: {
          locale: "zh-CN",
        },
        showDeveloperTools: "localhost",
        theme: "alternate",
        layout: "modern",
        documentDownloadType: "none",
        defaultOpenAllTags: true,
        orderRequiredPropertiesFirst: false,
        orderSchemaPropertiesBy: "preserve",
        // 生产环境禁止将管理员 Bearer 令牌持久化写入 localStorage
        persistAuth: process.env.NODE_ENV !== "production",
        slug: API_DOC_SLUG,
        defaultHttpClient: {
          targetKey: "shell",
          clientKey: "curl",
        },
      };
    }),
  );
}
