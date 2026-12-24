import type { Context, Next } from "hono";
import { getClientIp, lookupIpAddress } from "../service/ip.service";
import { getDb } from "../db";
import { sysSystemLogs, sysSystemLogDetails } from "../db/schema";
import { stripApiBasePath } from "./rbac";

const MAX_LOGGED_JSON_BODY_BYTES = 64 * 1024;
const SENSITIVE_FIELDS = new Set([
  "password",
  "confirmpassword",
  "currentpassword",
  "newpassword",
  "oldpassword",
  "accesstoken",
  "refreshtoken",
  "token",
  "secret",
  "secretkey",
  "apikey",
  "accesskey",
  "authorization",
  "x-api-key",
]);

const SENSITIVE_HEADERS = new Set([
  "authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
]);

export function redactSensitiveFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSensitiveFields);
  if (!value || typeof value !== "object") return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, nestedValue]) => [
      key,
      SENSITIVE_FIELDS.has(key.toLowerCase())
        ? "[REDACTED]"
        : redactSensitiveFields(nestedValue),
    ]),
  );
}

export function redactHeaders(
  headers: Record<string, string>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [
      key,
      SENSITIVE_HEADERS.has(key.toLowerCase()) ? "[REDACTED]" : value,
    ]),
  );
}

export function shouldOmitResponseBody(
  method: string,
  statusCode: number,
): boolean {
  const upper = method.toUpperCase();
  return statusCode < 400 && (upper === "GET" || upper === "HEAD");
}

export function sanitizeLoggedResponseBody(
  method: string,
  statusCode: number,
  rawResponseBody: string | null,
): string | null {
  if (shouldOmitResponseBody(method, statusCode)) {
    return "[read response body omitted]";
  }
  if (!rawResponseBody) return null;
  if (Buffer.byteLength(rawResponseBody, "utf8") > MAX_LOGGED_JSON_BODY_BYTES) {
    return "[response body omitted because it exceeds the log limit]";
  }
  try {
    return JSON.stringify(redactSensitiveFields(JSON.parse(rawResponseBody)));
  } catch {
    return rawResponseBody;
  }
}

async function getSafeRequestBody(c: Context): Promise<string | null> {
  const contentType = c.req.header("content-type")?.toLowerCase() || "";
  if (contentType.startsWith("multipart/form-data")) {
    return "[multipart/form-data omitted]";
  }
  if (!contentType.includes("application/json")) return null;

  const contentLength = Number(c.req.header("content-length"));
  if (
    Number.isFinite(contentLength) &&
    contentLength > MAX_LOGGED_JSON_BODY_BYTES
  ) {
    return "[JSON request body omitted because it exceeds the log limit]";
  }

  try {
    const raw = await c.req.raw.clone().text();
    if (!raw) return null;
    if (Buffer.byteLength(raw, "utf8") > MAX_LOGGED_JSON_BODY_BYTES) {
      return "[JSON request body omitted because it exceeds the log limit]";
    }
    return JSON.stringify(redactSensitiveFields(JSON.parse(raw)));
  } catch {
    return "[invalid JSON request body omitted]";
  }
}

export async function systemLogMiddleware(c: Context, next: Next) {
  if (c.req.method === "OPTIONS") {
    await next();
    return;
  }

  const url = new URL(c.req.url);
  const path = stripApiBasePath(url.pathname);
  const start = Date.now();
  const requestBody = await getSafeRequestBody(c);

  let username = "";
  let userId = 0;
  try {
    const user = c.get("user") as
      | { userId?: number; username?: string }
      | undefined;
    username = user?.username || "";
    userId = user?.userId ?? 0;
  } catch {
    /* anonymous request */
  }

  const ua = c.req.header("user-agent") || "";
  const browserMatch = ua.match(/(Chrome|Firefox|Safari|Edge|Opera)\/[\d.]+/);
  const browser = browserMatch ? browserMatch[0] : "Unknown";
  const systemMatch = ua.match(/\(([^)]+)\)/);
  let system = "Unknown";
  if (systemMatch) {
    const raw = systemMatch[1];
    if (/Windows NT/.test(raw)) system = "Windows";
    else if (/Mac OS X/.test(raw)) system = "macOS";
    else if (/Linux/.test(raw) && !/Android/.test(raw)) system = "Linux";
    else if (/Android/.test(raw)) system = "Android";
    else if (/iOS/.test(raw)) system = "iOS";
  }

  const module = path.split("/").filter(Boolean)[0] || "";
  const ip = getClientIp(c);

  const reqHeaders: Record<string, string> = {};
  c.req.raw.headers.forEach((value, key) => {
    reqHeaders[key] = SENSITIVE_HEADERS.has(key.toLowerCase())
      ? "[REDACTED]"
      : value;
  });

  try {
    await next();
  } catch (err) {
    const took = Date.now() - start;
    await writeLog({
      username,
      module,
      path,
      method: c.req.method,
      requestBody,
      ip,
      system,
      browser,
      status: 0,
      userId,
      took,
      error: (err as Error).message,
      reqHeaders,
      resHeaders: {},
    });
    throw err;
  }

  const took = Date.now() - start;
  const status = c.res.status < 400 ? 1 : 0;

  let responseBody: string | null = null;
  try {
    if (shouldOmitResponseBody(c.req.method, c.res.status)) {
      responseBody = "[read response body omitted]";
    } else {
      const resClone = c.res.clone();
      const rawResponseBody = await resClone.text().catch(() => null);
      responseBody = sanitizeLoggedResponseBody(
        c.req.method,
        c.res.status,
        rawResponseBody,
      );
    }
  } catch {
    /* ignore */
  }

  const resHeaders: Record<string, string> = {};
  c.res.headers.forEach((value, key) => {
    resHeaders[key] = SENSITIVE_HEADERS.has(key.toLowerCase())
      ? "[REDACTED]"
      : value;
  });

  writeLog({
    username,
    userId,
    module,
    path,
    method: c.req.method,
    requestBody,
    responseBody,
    ip,
    system,
    browser,
    status,
    took,
    reqHeaders,
    resHeaders,
  }).catch(() => {});
}

async function writeLog(params: {
  username: string;
  userId: number;
  module: string;
  path: string;
  method: string;
  requestBody: string | null;
  responseBody?: string | null;
  ip: string;
  system: string;
  browser: string;
  status: number;
  took: number;
  error?: string;
  reqHeaders: Record<string, string>;
  resHeaders: Record<string, string>;
}) {
  try {
    const db = await getDb();
    const operation = params.error
      ? `[Error] ${params.method} ${params.path} - ${params.error.slice(0, 100)}`
      : `${params.method} ${params.path}`;

    const [result] = await db.insert(sysSystemLogs).values({
      username: params.username || "anonymous",
      userId: params.userId ?? 0,
      module: params.module,
      operation,
      requestUrl: params.path,
      requestMethod: params.method,
      requestParams: params.requestBody ? params.requestBody.slice(0, 500) : null,
      responseData: params.responseBody ? params.responseBody.slice(0, 2000) : null,
      errorMessage: params.error || null,
      ip: params.ip,
      address: await lookupIpAddress(params.ip),
      system: params.system,
      browser: params.browser,
      takesTime: params.took,
      status: params.status,
      createdAt: new Date(),
    } as typeof sysSystemLogs.$inferInsert);

    const logId = Number(result.insertId);
    if (logId) {
      await db.insert(sysSystemLogDetails).values({
        logId,
        requestBody: params.requestBody || null,
        requestHeaders: JSON.stringify(params.reqHeaders),
        responseHeaders: JSON.stringify(params.resHeaders),
        responseBody: params.responseBody || null,
        traceId: `trace-${logId}-${Date.now()}`,
        requestTime: new Date(),
      } as typeof sysSystemLogDetails.$inferInsert);
    }
  } catch {
    /* best-effort audit logging */
  }
}
