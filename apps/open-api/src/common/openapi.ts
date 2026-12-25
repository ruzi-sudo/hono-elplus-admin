import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context, Next } from "hono";
import { Scalar } from "@scalar/hono-api-reference";
import {
  APP_KEY_HEADER,
  APP_NONCE_HEADER,
  APP_SECRET_HEADER,
  APP_SIGNATURE_HEADER,
  APP_TIMESTAMP_HEADER,
  DEFAULT_SCALAR_CDN_URL,
  OPEN_API_DOC_SLUG,
  OPEN_API_DOC_SUFFIX,
  OPEN_API_DOCS_PATH,
  PUBLIC_API_TAGS,
} from "./constants";
import { isOpenApiDocsEnabled } from "./docs-toggle";
import { buildLlmsTxt, resolveRequestOrigin } from "./llms";

export const OPEN_API_APP_KEY_SCHEME_NAME = "OpenApiAppKey";
export const OPEN_API_APP_SECRET_SCHEME_NAME = "OpenApiAppSecret";

const DOCS_DIR_URL = new URL("../../docs/", import.meta.url);
const OVERVIEW_DOC_URL = new URL("overview.md", DOCS_DIR_URL);
const AUTHENTICATION_DOC_URL = new URL("authentication.md", DOCS_DIR_URL);
const ERROR_HANDLE_DOC_URL = new URL("error-handle.md", DOCS_DIR_URL);
const LLMS_DOC_URL = new URL("llms.md", DOCS_DIR_URL);

const FALLBACK_OVERVIEW_DOC = `### 接入说明

本文档提供 PureAdmin Open API（OpenAPI 3.1）对外公共服务规范。

##### 在线测试说明

公开接口可直接在线调试；受保护接口请在右侧「身份验证」填入有效 \`X-App-Key\` 与 \`X-App-Secret\`，客户端会在本地自动完成 HMAC-SHA256 签名并剥离 \`X-App-Secret\`。`;

const PUBLIC_API_TAG_SET: ReadonlySet<string> = new Set(PUBLIC_API_TAGS);
const HTTP_METHOD_KEYS = new Set(["get", "post"]);

const registeredApps = new WeakSet<object>();
const cachedDocuments = new WeakMap<
  object,
  Map<string, Record<string, unknown>>
>();

export function loadDocFile(docPath: URL | string, fallback = ""): string {
  try {
    const content = readFileSync(docPath, "utf8").trim();
    return content || fallback;
  } catch {
    return fallback;
  }
}

export function loadOverviewDoc(): string {
  return loadDocFile(OVERVIEW_DOC_URL, FALLBACK_OVERVIEW_DOC);
}

export function resolveScalarCdnUrl(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const custom =
    env.OPEN_API_SCALAR_CDN_URL?.trim() || env.SCALAR_CDN_URL?.trim();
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
/* 1. 移除聚焦指示器（黑色边框） */
*:focus {
  outline: none;
}

/* 2. 自定义细滚动条样式（WebKit + Firefox） */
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

/* 3. 鉴权面板精简：合并为单行 X-App-Key / X-App-Secret 输入 */
tr:has([aria-label="OpenApiAppKey: header"]),
tr:has([aria-label="OpenApiAppKey: header"]) + tr,
tr:has([aria-label="OpenApiAppSecret: header"]),
tr:has([aria-label="OpenApiAppSecret: header"]) + tr {
  display: none !important;
}
tr:has([aria-label="OpenApiAppKey: header"]) + tr + tr label,
tr:has([aria-label="OpenApiAppSecret: header"]) + tr + tr label {
  font-size: 0 !important;
  line-height: 0 !important;
}
tr:has([aria-label="OpenApiAppKey: header"]) + tr + tr label::before {
  content: "X-App-Key";
  font-size: var(--scalar-small, 13px);
  line-height: 1.25rem;
  white-space: nowrap;
}
tr:has([aria-label="OpenApiAppSecret: header"]) + tr + tr label::before {
  content: "X-App-Secret";
  font-size: var(--scalar-small, 13px);
  line-height: 1.25rem;
  white-space: nowrap;
}
`;

/**
 * Scalar 浏览器端请求发送前自动算签钩子（必须 100% 自包含，禁止引用任何外部模块变量）：
 * - 始终优先删除 X-App-Secret，防止密钥进入网络请求；
 * - 公开匿名路径（/health、/meta、/announcements）直接放行；
 * - 受保护路径自动校验凭证、生成 Timestamp/Nonce、规范化 Query、计算 Body SHA-256 与 HMAC-SHA256（含纯 JS 降级）。
 */
export async function signOpenApiDocsRequest({
  request,
  envVariables,
}: {
  request?: Request;
  envVariables?: Record<string, string>;
} = {}) {
  if (!request) return;

  const rawSecret = String(request.headers.get("X-App-Secret") || "").trim();
  request.headers.delete("X-App-Secret");

  const origin =
    typeof globalThis.location?.origin === "string"
      ? globalThis.location.origin
      : "http://localhost";
  const parsedUrl = new URL(request.url, origin);
  const publicPaths = new Set([
    "/open/v1/health",
    "/open/v1/meta",
    "/open/v1/announcements",
  ]);
  if (publicPaths.has(parsedUrl.pathname)) {
    return;
  }

  const placeholders = new Set([
    "<appKey>",
    "<accessKey>",
    "<secretKey>",
    "YOUR_SECRET_TOKEN",
    "YOUR_API_KEY",
  ]);
  const secret = rawSecret || String(envVariables?.secretKey || "").trim();
  if (!secret || placeholders.has(secret)) {
    const message =
      "请先在「身份验证」中填写有效的 X-App-Secret（Secret Key），未填写时不允许发送受保护接口测试请求。";
    if (typeof globalThis.alert === "function") globalThis.alert(message);
    throw new Error(message);
  }

  const appKey = String(request.headers.get("X-App-Key") || "").trim();
  if (!appKey || placeholders.has(appKey)) {
    const message =
      "请先在「身份验证」中填写有效的 X-App-Key（App Key），未填写时不允许发送受保护接口测试请求。";
    if (typeof globalThis.alert === "function") globalThis.alert(message);
    throw new Error(message);
  }

  const rawTs = String(request.headers.get("X-App-Timestamp") || "").trim();
  const timestamp =
    rawTs && rawTs !== "<timestamp>"
      ? rawTs
      : Math.floor(Date.now() / 1000).toString();

  const rawNonce = String(request.headers.get("X-App-Nonce") || "").trim();
  let nonce = rawNonce && rawNonce !== "<nonce>" ? rawNonce : "";
  if (!nonce) {
    const rand = new Uint8Array(16);
    if (typeof globalThis.crypto?.getRandomValues === "function") {
      globalThis.crypto.getRandomValues(rand);
    } else {
      for (let i = 0; i < 16; i += 1) {
        rand[i] = Math.floor(Math.random() * 256);
      }
    }
    let hexNonce = "";
    for (let i = 0; i < rand.length; i += 1) {
      hexNonce += rand[i].toString(16).padStart(2, "0");
    }
    nonce = hexNonce;
  }

  const pairs: Array<[string, string]> = [];
  parsedUrl.searchParams.forEach((value, key) => {
    pairs.push([key, value]);
  });
  pairs.sort((a, b) =>
    a[0] === b[0]
      ? a[1] < b[1]
        ? -1
        : a[1] > b[1]
          ? 1
          : 0
      : a[0] < b[0]
        ? -1
        : 1,
  );
  const canonicalQuery = pairs
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");

  const method = (request.method || "GET").toUpperCase();
  const contentType = (request.headers.get("content-type") || "").toLowerCase();
  const rawBody =
    method === "GET" ||
    method === "HEAD" ||
    contentType.includes("multipart/form-data")
      ? ""
      : await request.clone().text();

  const encoder = new TextEncoder();
  const bodyBytes = encoder.encode(rawBody);
  let sigBytes: Uint8Array;

  if (globalThis.crypto?.subtle) {
    const bodyHashBuf = await globalThis.crypto.subtle.digest(
      "SHA-256",
      bodyBytes,
    );
    const bodyHashBytes = new Uint8Array(bodyHashBuf);
    let bodySha256 = "";
    for (let i = 0; i < bodyHashBytes.length; i += 1) {
      bodySha256 += bodyHashBytes[i].toString(16).padStart(2, "0");
    }

    const canonicalString = [
      timestamp,
      nonce,
      method,
      parsedUrl.pathname,
      canonicalQuery,
      bodySha256,
    ].join("\n");

    const key = await globalThis.crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    sigBytes = new Uint8Array(
      await globalThis.crypto.subtle.sign(
        "HMAC",
        key,
        encoder.encode(canonicalString),
      ),
    );
  } else {
    // 非安全上下文（如内网 HTTP）纯 JS SHA-256 + HMAC-SHA256 降级（无嵌套具名函数，兼容所有打包/序列化环境）
    const K = new Uint32Array([
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
      0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
      0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
      0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
      0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
      0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
      0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
      0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
      0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ]);
    const rawKey = encoder.encode(secret);
    let keyBytes: Uint8Array = rawKey;
    let msgBytes = new Uint8Array(0);
    const ipad = new Uint8Array(64);
    const opad = new Uint8Array(64);
    let innerHash = new Uint8Array(32);
    sigBytes = new Uint8Array(32);

    // stage 0: SHA-256(bodyBytes) -> canonicalString -> msgBytes
    // stage 1: (可选) 当 rawKey > 64 字节时压缩为 SHA-256(rawKey)
    // stage 2: SHA-256(ipad || msgBytes)
    // stage 3: SHA-256(opad || innerHash)
    for (let stage = 0; stage < 4; stage += 1) {
      if (stage === 1 && rawKey.length <= 64) {
        continue;
      }

      let data: Uint8Array;
      if (stage === 0) {
        data = bodyBytes;
      } else if (stage === 1) {
        data = rawKey;
      } else if (stage === 2) {
        for (let i = 0; i < 64; i += 1) {
          const k = i < keyBytes.length ? keyBytes[i] : 0;
          ipad[i] = k ^ 0x36;
          opad[i] = k ^ 0x5c;
        }
        data = new Uint8Array(64 + msgBytes.length);
        data.set(ipad, 0);
        data.set(msgBytes, 64);
      } else {
        data = new Uint8Array(64 + 32);
        data.set(opad, 0);
        data.set(innerHash, 64);
      }

      const bitLen = data.length * 8;
      const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
      const padded = new Uint8Array(paddedLen);
      padded.set(data);
      padded[data.length] = 0x80;
      const view = new DataView(padded.buffer);
      view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
      view.setUint32(paddedLen - 4, bitLen >>> 0, false);

      let h0 = 0x6a09e667;
      let h1 = 0xbb67ae85;
      let h2 = 0x3c6ef372;
      let h3 = 0xa54ff53a;
      let h4 = 0x510e527f;
      let h5 = 0x9b05688c;
      let h6 = 0x1f83d9ab;
      let h7 = 0x5be0cd19;
      const w = new Uint32Array(64);

      for (let offset = 0; offset < paddedLen; offset += 64) {
        for (let i = 0; i < 16; i += 1) {
          w[i] = view.getUint32(offset + i * 4, false);
        }
        for (let i = 16; i < 64; i += 1) {
          const s0 =
            ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
            ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
            (w[i - 15] >>> 3);
          const s1 =
            ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
            ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
            (w[i - 2] >>> 10);
          w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }
        let a = h0;
        let b = h1;
        let c = h2;
        let d = h3;
        let e = h4;
        let f = h5;
        let g = h6;
        let h = h7;
        for (let i = 0; i < 64; i += 1) {
          const s1 =
            ((e >>> 6) | (e << 26)) ^
            ((e >>> 11) | (e << 21)) ^
            ((e >>> 25) | (e << 7));
          const ch = (e & f) ^ (~e & g);
          const temp1 = (h + s1 + ch + K[i] + w[i]) >>> 0;
          const s0 =
            ((a >>> 2) | (a << 30)) ^
            ((a >>> 13) | (a << 19)) ^
            ((a >>> 22) | (a << 10));
          const maj = (a & b) ^ (a & c) ^ (b & c);
          const temp2 = (s0 + maj) >>> 0;
          h = g;
          g = f;
          f = e;
          e = (d + temp1) >>> 0;
          d = c;
          c = b;
          b = a;
          a = (temp1 + temp2) >>> 0;
        }
        h0 = (h0 + a) >>> 0;
        h1 = (h1 + b) >>> 0;
        h2 = (h2 + c) >>> 0;
        h3 = (h3 + d) >>> 0;
        h4 = (h4 + e) >>> 0;
        h5 = (h5 + f) >>> 0;
        h6 = (h6 + g) >>> 0;
        h7 = (h7 + h) >>> 0;
      }

      const out = new Uint8Array(32);
      const outView = new DataView(out.buffer);
      outView.setUint32(0, h0, false);
      outView.setUint32(4, h1, false);
      outView.setUint32(8, h2, false);
      outView.setUint32(12, h3, false);
      outView.setUint32(16, h4, false);
      outView.setUint32(20, h5, false);
      outView.setUint32(24, h6, false);
      outView.setUint32(28, h7, false);

      if (stage === 0) {
        let bodySha256 = "";
        for (let i = 0; i < out.length; i += 1) {
          bodySha256 += out[i].toString(16).padStart(2, "0");
        }
        const canonicalString = [
          timestamp,
          nonce,
          method,
          parsedUrl.pathname,
          canonicalQuery,
          bodySha256,
        ].join("\n");
        msgBytes = encoder.encode(canonicalString);
      } else if (stage === 1) {
        keyBytes = out;
      } else if (stage === 2) {
        innerHash = out;
      } else {
        sigBytes = out;
      }
    }
  }

  let sigHex = "";
  for (let i = 0; i < sigBytes.length; i += 1) {
    sigHex += sigBytes[i].toString(16).padStart(2, "0");
  }

  request.headers.delete("X-App-Secret");
  request.headers.set("X-App-Key", appKey);
  request.headers.set("X-App-Timestamp", timestamp);
  request.headers.set("X-App-Nonce", nonce);
  request.headers.set("X-App-Signature", sigHex);
}

function registerOpenapiMetadata(app: OpenAPIHono<any>) {
  if (registeredApps.has(app)) return;
  registeredApps.add(app);

  app.openAPIRegistry.registerComponent(
    "securitySchemes",
    OPEN_API_APP_KEY_SCHEME_NAME,
    {
      type: "apiKey",
      in: "header",
      name: APP_KEY_HEADER,
    },
  );
  app.openAPIRegistry.registerComponent(
    "securitySchemes",
    OPEN_API_APP_SECRET_SCHEME_NAME,
    {
      type: "apiKey",
      in: "header",
      name: APP_SECRET_HEADER,
    },
  );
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

function injectSignatureHeaders(
  op: Record<string, unknown>,
): Record<string, unknown> {
  if (Array.isArray(op.security) && op.security.length === 0) {
    return op;
  }

  const existingParams = Array.isArray(op.parameters) ? op.parameters : [];
  const existingNames = new Set(
    existingParams
      .filter((p): p is Record<string, unknown> =>
        Boolean(p && typeof p === "object"),
      )
      .map((p) => String(p.name || "").toLowerCase()),
  );

  const injected: Record<string, unknown>[] = [];
  if (!existingNames.has(APP_TIMESTAMP_HEADER.toLowerCase())) {
    injected.push({
      name: APP_TIMESTAMP_HEADER,
      in: "header",
      required: true,
      description:
        "当前 Unix 秒级时间戳（允许 ±300 秒偏移，在线调试可留空自动生成）",
      schema: { type: "string", example: "<timestamp>" },
    });
  }
  if (!existingNames.has(APP_NONCE_HEADER.toLowerCase())) {
    injected.push({
      name: APP_NONCE_HEADER,
      in: "header",
      required: true,
      description:
        "单次请求唯一随机串（16-64 位，防重放，在线调试可留空自动生成）",
      schema: { type: "string", example: "<nonce>" },
    });
  }
  if (!existingNames.has(APP_SIGNATURE_HEADER.toLowerCase())) {
    injected.push({
      name: APP_SIGNATURE_HEADER,
      in: "header",
      required: true,
      description:
        "64 位小写十六进制 HMAC-SHA256 签名（在线调试由本地钩子自动计算）",
      schema: {
        type: "string",
        example:
          "4f9c2a1b8e7d6c5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a",
      },
    });
  }

  const { security: _inherited, ...restOp } = op;
  return {
    ...restOp,
    parameters: [...injected, ...existingParams],
  };
}

function filterAndNormalizePaths(
  rawPaths: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!rawPaths) return {};
  const filtered: Record<string, unknown> = {};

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
      if (!opTags.some((tag) => PUBLIC_API_TAG_SET.has(tag))) {
        continue;
      }
      hasAllowedOp = true;
      nextItem[key] = injectSignatureHeaders(op);
    }

    if (hasAllowedOp) {
      filtered[pathKey] = nextItem;
    }
  }

  return filtered;
}

export function buildOpenapiDocument(
  app: OpenAPIHono<any>,
  title: string,
  version: string,
): Record<string, unknown> {
  registerOpenapiMetadata(app);

  const envLabel = resolveEnvironmentLabel();
  const cacheKey = `${title}\0${version}\0${envLabel}`;
  let appCache = cachedDocuments.get(app);
  const existing = appCache?.get(cacheKey);
  if (existing) {
    return existing;
  }

  const rawDocument = app.getOpenAPI31Document({
    openapi: "3.1.0",
    info: {
      title: `${title} · ${OPEN_API_DOC_SUFFIX}`,
      version,
      description: buildInfoDescription(),
    },
    servers: [{ url: "/", description: "当前环境" }],
    security: [
      {
        [OPEN_API_APP_KEY_SCHEME_NAME]: [],
        [OPEN_API_APP_SECRET_SCHEME_NAME]: [],
      },
    ],
    tags: [
      ...PUBLIC_API_TAGS.map((name) => ({ name })),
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
    paths: filterAndNormalizePaths(
      rawDocument.paths as Record<string, unknown> | undefined,
    ),
  };

  if (!appCache) {
    appCache = new Map();
    cachedDocuments.set(app, appCache);
  }
  appCache.set(cacheKey, document);
  return document;
}

const ensureOpenApiDocsEnabled = async (c: Context, next: Next) => {
  if (!isOpenApiDocsEnabled()) {
    return c.json({ code: 404, message: "Not found" }, 404);
  }
  await next();
};

export function setupOpenapi(
  app: OpenAPIHono<any>,
  title: string,
  version: string,
) {
  registerOpenapiMetadata(app);
  const fullTitle = `${title} · ${OPEN_API_DOC_SUFFIX}`;

  app.use("/docs", ensureOpenApiDocsEnabled);
  app.use("/docs/*", ensureOpenApiDocsEnabled);
  app.use("/llms.txt", ensureOpenApiDocsEnabled);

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

  app.get("/docs/openapi.json", (c) => {
    c.header("Access-Control-Allow-Origin", "*");
    c.header("Cache-Control", "public, max-age=60");
    return c.json(buildOpenapiDocument(app, title, version), 200);
  });

  app.get(
    "/docs",
    Scalar((c) => {
      const nonce = randomBytes(16).toString("base64");
      c.header("Content-Security-Policy", buildDocsCspHeader(nonce));
      c.header("Cache-Control", "no-store");
      return {
        url: `${OPEN_API_DOCS_PATH}/openapi.json`,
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
        persistAuth: process.env.NODE_ENV !== "production",
        slug: OPEN_API_DOC_SLUG,
        defaultHttpClient: {
          targetKey: "shell",
          clientKey: "curl",
        },
        onRequestBuilt: signOpenApiDocsRequest,
      };
    }),
  );
}
