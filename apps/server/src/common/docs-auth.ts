import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import {
  DOCS_COOKIE_PATH,
  DOCS_SESSION_COOKIE_NAME,
  DOCS_SESSION_TTL_SECONDS,
} from "./constants";
import { isHttpsRequest } from "./csrf";

export { DOCS_SESSION_COOKIE_NAME, DOCS_SESSION_TTL_SECONDS };

export interface DocsAuthConfig {
  enabled: boolean;
  password: string;
}

const TRUTHY_ENV_VALUES: ReadonlySet<string> = new Set([
  "true",
  "1",
  "yes",
  "on",
]);
const FALSY_ENV_VALUES: ReadonlySet<string> = new Set([
  "false",
  "0",
  "no",
  "off",
]);

/**
 * 解析环境变量 ENABLE_DOCS：
 * - 支持 true/1/yes/on 开启、false/0/no/off 关闭（忽略首尾空白与大小写）；
 * - 未配置时非生产环境默认开启、生产环境默认关闭；
 * - 无法识别的非法值按 fail-closed 原则默认关闭，防止拼写错误意外暴露内部 API 文档。
 */
export function isApiDocsEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const raw = env.ENABLE_DOCS?.trim().toLowerCase();
  if (!raw) {
    return env.NODE_ENV !== "production";
  }
  if (TRUTHY_ENV_VALUES.has(raw)) {
    return true;
  }
  if (FALSY_ENV_VALUES.has(raw)) {
    return false;
  }
  return false;
}

export function resolveDocsAuthConfig(
  env: NodeJS.ProcessEnv = process.env,
): DocsAuthConfig {
  const enabled = isApiDocsEnabled(env);
  const password = env.DOCS_PASSWORD?.trim() || "";
  return { enabled, password };
}

function constantTimeEquals(left: string, right: string): boolean {
  const leftDigest = createHash("sha256").update(left).digest();
  const rightDigest = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftDigest, rightDigest);
}

function deriveDocsSigningKey(
  password: string,
  env: NodeJS.ProcessEnv = process.env,
): Buffer {
  const rootSecret = env.BETTER_AUTH_SECRET?.trim() || password;
  return createHmac("sha256", rootSecret)
    .update(`scalar-docs-session:${password}`)
    .digest();
}

export function verifyDocsCredentials(
  password: string,
  config: DocsAuthConfig = resolveDocsAuthConfig(),
): boolean {
  if (!config.password || !password) return false;
  return constantTimeEquals(password, config.password);
}

export function createDocsSessionToken(
  config: DocsAuthConfig = resolveDocsAuthConfig(),
  env: NodeJS.ProcessEnv = process.env,
  nowMs = Date.now(),
): string {
  const exp = Math.floor(nowMs / 1000) + DOCS_SESSION_TTL_SECONDS;
  const nonce = randomBytes(16).toString("base64url");
  const payload = `${exp}.${nonce}`;
  const sig = createHmac("sha256", deriveDocsSigningKey(config.password, env))
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyDocsSessionToken(
  token: string | undefined,
  config: DocsAuthConfig = resolveDocsAuthConfig(),
  env: NodeJS.ProcessEnv = process.env,
  nowMs = Date.now(),
): boolean {
  if (!token || !config.password) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;

  const [expRaw, nonce, providedSig] = parts;
  if (!expRaw || !nonce || !providedSig) return false;

  const exp = Number(expRaw);
  if (!Number.isSafeInteger(exp) || exp <= Math.floor(nowMs / 1000)) {
    return false;
  }

  const expectedSig = createHmac(
    "sha256",
    deriveDocsSigningKey(config.password, env),
  )
    .update(`${expRaw}.${nonce}`)
    .digest("base64url");
  return constantTimeEquals(providedSig, expectedSig);
}

export function verifyBasicAuthHeader(
  authHeader: string | undefined,
  config: DocsAuthConfig = resolveDocsAuthConfig(),
): boolean {
  if (!authHeader || !config.password) return false;
  if (!authHeader.toLowerCase().startsWith("basic ")) return false;
  const encoded = authHeader.slice(6).trim();
  if (!encoded) return false;

  try {
    const decoded = Buffer.from(encoded, "base64").toString("utf8");
    const separatorIndex = decoded.indexOf(":");
    const password =
      separatorIndex >= 0 ? decoded.slice(separatorIndex + 1) : decoded;
    return verifyDocsCredentials(password, config);
  } catch {
    return false;
  }
}

export function isDocsRequestAuthenticated(
  c: Context,
  config: DocsAuthConfig = resolveDocsAuthConfig(),
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!config.password) return false;
  const sessionCookie = getCookie(c, DOCS_SESSION_COOKIE_NAME);
  if (verifyDocsSessionToken(sessionCookie, config, env)) {
    return true;
  }
  return verifyBasicAuthHeader(c.req.header("Authorization"), config);
}

function buildDocsCookieOptions(
  c: Context,
  env: NodeJS.ProcessEnv = process.env,
) {
  return {
    httpOnly: true,
    sameSite: "Lax" as const,
    secure: isHttpsRequest(c, env) || env.NODE_ENV === "production",
    path: DOCS_COOKIE_PATH,
  };
}

export function setDocsSessionCookie(
  c: Context,
  config: DocsAuthConfig = resolveDocsAuthConfig(),
  env: NodeJS.ProcessEnv = process.env,
): void {
  const token = createDocsSessionToken(config, env);
  setCookie(c, DOCS_SESSION_COOKIE_NAME, token, {
    ...buildDocsCookieOptions(c, env),
    maxAge: DOCS_SESSION_TTL_SECONDS,
  });
}

export function clearDocsSessionCookie(
  c: Context,
  env: NodeJS.ProcessEnv = process.env,
): void {
  deleteCookie(c, DOCS_SESSION_COOKIE_NAME, buildDocsCookieOptions(c, env));
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderDocsLoginPage(options: {
  title: string;
  errorMessage?: string;
  nonce: string;
}): string {
  const safeTitle = escapeHtml(options.title);
  const safeError = options.errorMessage
    ? `<div class="alert" role="alert">${escapeHtml(options.errorMessage)}</div>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex,nofollow" />
  <title>${safeTitle} — Sign In</title>
  <style nonce="${options.nonce}">
    :root {
      color-scheme: light dark;
      --bg: #f5f7fa;
      --card: #ffffff;
      --border: #dcdfe6;
      --text: #1f2937;
      --muted: #6b7280;
      --primary: #2563eb;
      --primary-hover: #1d4ed8;
      --danger-bg: #fef2f2;
      --danger-border: #fecaca;
      --danger-text: #b91c1c;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0f172a;
        --card: #1e293b;
        --border: #334155;
        --text: #f1f5f9;
        --muted: #94a3b8;
        --primary: #3b82f6;
        --primary-hover: #2563eb;
        --danger-bg: #450a0a;
        --danger-border: #7f1d1d;
        --danger-text: #fca5a5;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    main {
      width: 100%;
      max-width: 400px;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 28px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.08);
    }
    h1 {
      margin: 0 0 6px;
      font-size: 20px;
      line-height: 1.3;
    }
    p.subtitle {
      margin: 0 0 20px;
      font-size: 13px;
      color: var(--muted);
    }
    .alert {
      margin-bottom: 16px;
      padding: 10px 12px;
      border-radius: 8px;
      font-size: 13px;
      background: var(--danger-bg);
      border: 1px solid var(--danger-border);
      color: var(--danger-text);
    }
    .field {
      margin-bottom: 16px;
    }
    label {
      display: block;
      margin-bottom: 6px;
      font-size: 13px;
      font-weight: 600;
    }
    .input-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }
    input {
      width: 100%;
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: transparent;
      color: var(--text);
      font-size: 14px;
    }
    input:focus {
      outline: 2px solid var(--primary);
      outline-offset: 1px;
    }
    .password-input {
      padding-right: 64px;
    }
    .toggle-btn {
      position: absolute;
      right: 8px;
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 12px;
      cursor: pointer;
      padding: 4px 6px;
    }
    .submit-btn {
      width: 100%;
      padding: 10px 16px;
      border: none;
      border-radius: 8px;
      background: var(--primary);
      color: #ffffff;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
    .submit-btn:hover {
      background: var(--primary-hover);
    }
  </style>
</head>
<body>
  <main>
    <h1>${safeTitle}</h1>
    <p class="subtitle">Enter the documentation password to access Scalar API docs and download the OpenAPI specification.</p>
    ${safeError}
    <form method="post" action="/api/v1/docs/login">
      <div class="field">
        <label for="docs-password">Password</label>
        <div class="input-wrap">
          <input
            id="docs-password"
            name="password"
            type="password"
            class="password-input"
            autocomplete="current-password"
            enterkeyhint="done"
            autofocus
            required
          />
          <button type="button" id="toggle-password" class="toggle-btn" aria-label="Show password">Show</button>
        </div>
      </div>
      <button type="submit" class="submit-btn">Sign In</button>
    </form>
  </main>
  <script nonce="${options.nonce}">
    (function () {
      var btn = document.getElementById("toggle-password");
      var input = document.getElementById("docs-password");
      if (!btn || !input) return;
      btn.addEventListener("click", function () {
        var showing = input.type === "text";
        input.type = showing ? "password" : "text";
        btn.textContent = showing ? "Show" : "Hide";
        btn.setAttribute("aria-label", showing ? "Show password" : "Hide password");
      });
    })();
  </script>
</body>
</html>`;
}
