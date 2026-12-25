import { randomUUID } from "node:crypto";
import type { Context, Next } from "hono";
import {
  LOG_MAX_BODY_BYTES,
  LOG_MAX_BODY_CHARS,
  LOG_SENSITIVE_FIELDS,
  OPEN_API_LOG_SKIP_PATHS,
  REQUEST_ID_PATTERN,
} from "../common/constants";

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatLocalTimestamp(date = new Date()): string {
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absOffset = Math.abs(offsetMinutes);
  const offsetHours = padTwo(Math.floor(absOffset / 60));
  const offsetMins = padTwo(absOffset % 60);

  return (
    `${date.getFullYear()}-${padTwo(date.getMonth() + 1)}-${padTwo(date.getDate())}` +
    `T${padTwo(date.getHours())}:${padTwo(date.getMinutes())}:${padTwo(date.getSeconds())}` +
    `${sign}${offsetHours}:${offsetMins}`
  );
}

export function sanitizeLogText(value: string): string {
  return value.replace(/[\r\n\u0000-\u001f\u007f]+/g, " ").trim();
}

export function truncateForLog(
  text: string,
  maxChars = LOG_MAX_BODY_CHARS,
): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}...(truncated, total ${text.length} chars)`;
}

export function redactSensitiveData(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSensitiveData);
  if (!value || typeof value !== "object") return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, nestedValue]) => [
      key,
      LOG_SENSITIVE_FIELDS.has(key.toLowerCase())
        ? "[REDACTED]"
        : redactSensitiveData(nestedValue),
    ]),
  );
}

export function resolveSafeRequestId(headerValue: string | undefined): string {
  const trimmed = headerValue?.trim();
  if (trimmed && REQUEST_ID_PATTERN.test(trimmed)) {
    return trimmed;
  }
  return randomUUID();
}

async function readSanitizedParams(c: Context, url: URL): Promise<string> {
  const queryEntries = Object.fromEntries(url.searchParams.entries());
  const hasQuery = Object.keys(queryEntries).length > 0;
  let bodyValue: unknown = undefined;

  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const contentType = c.req.header("content-type")?.toLowerCase() || "";
    const contentLength = Number(c.req.header("content-length"));
    if (Number.isFinite(contentLength) && contentLength > LOG_MAX_BODY_BYTES) {
      bodyValue = `[body omitted, ${contentLength} bytes]`;
    } else if (contentType.includes("application/json")) {
      try {
        const raw = await c.req.raw.clone().text();
        if (raw && Buffer.byteLength(raw, "utf8") <= LOG_MAX_BODY_BYTES) {
          bodyValue = redactSensitiveData(JSON.parse(raw));
        } else if (raw) {
          bodyValue = `[body omitted, ${Buffer.byteLength(raw, "utf8")} bytes]`;
        }
      } catch {
        bodyValue = "[unparseable JSON omitted]";
      }
    } else if (contentType) {
      bodyValue = `[${contentType.split(";")[0]} omitted]`;
    }
  }

  if (hasQuery && bodyValue !== undefined) {
    return truncateForLog(
      JSON.stringify({
        query: redactSensitiveData(queryEntries),
        body: bodyValue,
      }),
    );
  }
  if (hasQuery) {
    return truncateForLog(JSON.stringify(redactSensitiveData(queryEntries)));
  }
  if (bodyValue !== undefined) {
    return truncateForLog(JSON.stringify(bodyValue));
  }
  return "{}";
}

export async function requestLoggerMiddleware(
  c: Context,
  next: Next,
): Promise<void> {
  const requestId = resolveSafeRequestId(c.req.header("x-request-id"));
  c.set("requestId", requestId);

  const method = c.req.method.toUpperCase();
  const url = new URL(c.req.url);
  const path = sanitizeLogText(url.pathname);

  if (method === "OPTIONS" || OPEN_API_LOG_SKIP_PATHS.has(url.pathname)) {
    await next();
    c.res.headers.set("X-Request-Id", requestId);
    return;
  }

  const startedAt = Date.now();
  const paramsText = sanitizeLogText(await readSanitizedParams(c, url));
  console.log(
    `${formatLocalTimestamp()} [OpenAPI][INFO] [${requestId} ${method} ${path}]->${paramsText}`,
  );

  await next();
  c.res.headers.set("X-Request-Id", requestId);

  const elapsedMs = Date.now() - startedAt;
  const status = c.res.status;
  const level = status >= 500 ? "ERROR" : status >= 400 ? "WARN" : "INFO";
  console.log(
    `${formatLocalTimestamp()} [OpenAPI][${level}] [${requestId} ${method} ${path}]<-[status:${status} duration:${elapsedMs}ms]`,
  );
}
