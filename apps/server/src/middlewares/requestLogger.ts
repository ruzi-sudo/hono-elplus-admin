import { randomUUID } from "node:crypto";
import type { Context, Next } from "hono";
import {
  LOG_MAX_BODY_BYTES,
  LOG_MAX_BODY_CHARS,
  LOG_SENSITIVE_FIELDS,
  LOG_SKIP_DOC_PATHS,
} from "../common/constants";

export function formatLocalTimestamp(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absOffset = Math.abs(offsetMinutes);
  const offsetHours = pad(Math.floor(absOffset / 60));
  const offsetMins = pad(absOffset % 60);

  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `${sign}${offsetHours}:${offsetMins}`
  );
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

export function sanitizeLogText(value: string): string {
  return value.replace(/[\r\n\u0000-\u001f\u007f]+/g, " ").trim();
}

export function truncateForLog(text: string, maxChars = LOG_MAX_BODY_CHARS): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}...(truncated, total ${text.length} chars)`;
}

function redactFormEncoded(raw: string): Record<string, unknown> {
  const params = new URLSearchParams(raw);
  const obj: Record<string, unknown> = {};
  for (const [key, value] of params.entries()) {
    obj[key] = value;
  }
  return redactSensitiveData(obj) as Record<string, unknown>;
}

function formatPayloadText(raw: string, contentType: string): string {
  if (!raw) return "{}";
  if (contentType.includes("application/json")) {
    try {
      const parsed = JSON.parse(raw);
      return truncateForLog(JSON.stringify(redactSensitiveData(parsed)));
    } catch {
      return "[unparseable JSON omitted]";
    }
  }
  if (contentType.includes("x-www-form-urlencoded")) {
    return truncateForLog(JSON.stringify(redactFormEncoded(raw)));
  }
  if (contentType.startsWith("text/plain")) {
    return "[text/plain omitted]";
  }
  return `[${contentType.split(";")[0] || "binary"} omitted]`;
}

const REDACTED_BODY_PATH_PATTERN =
  /(?:^|\/)(?:docs\/login|password)(?:$|\/)/i;

async function readRequestParams(c: Context, url: URL): Promise<string> {
  const queryEntries = Object.fromEntries(url.searchParams.entries());
  const hasQuery = Object.keys(queryEntries).length > 0;

  const contentType = c.req.header("content-type")?.toLowerCase() || "";
  let bodyValue: unknown = undefined;

  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    if (REDACTED_BODY_PATH_PATTERN.test(url.pathname)) {
      bodyValue = "[sensitive body redacted]";
    } else if (contentType.startsWith("multipart/form-data")) {
      bodyValue = "[multipart/form-data omitted]";
    } else {
      const contentLength = Number(c.req.header("content-length"));
      if (Number.isFinite(contentLength) && contentLength > LOG_MAX_BODY_BYTES) {
        bodyValue = `[body omitted, ${contentLength} bytes]`;
      } else {
        try {
          const raw = await c.req.raw.clone().text();
          if (raw) {
            const rawBytes = Buffer.byteLength(raw, "utf8");
            if (rawBytes > LOG_MAX_BODY_BYTES) {
              bodyValue = `[body omitted, ${rawBytes} bytes]`;
            } else if (contentType.includes("application/json")) {
              bodyValue = redactSensitiveData(JSON.parse(raw));
            } else if (contentType.includes("x-www-form-urlencoded")) {
              bodyValue = redactFormEncoded(raw);
            } else {
              bodyValue = `[${contentType.split(";")[0] || "raw"} body omitted]`;
            }
          }
        } catch {
          bodyValue = "[unreadable body]";
        }
      }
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
    return typeof bodyValue === "string"
      ? truncateForLog(bodyValue)
      : truncateForLog(JSON.stringify(bodyValue));
  }
  return "{}";
}

async function readResponsePayload(res: Response): Promise<string> {
  const contentType = res.headers.get("content-type")?.toLowerCase() || "";
  if (
    !contentType.includes("application/json") &&
    !contentType.startsWith("text/plain")
  ) {
    return `[${contentType.split(";")[0] || "empty"} omitted]`;
  }

  const contentLength = Number(res.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > LOG_MAX_BODY_BYTES) {
    return `[response omitted, ${contentLength} bytes]`;
  }

  try {
    const raw = await res.clone().text();
    const rawBytes = Buffer.byteLength(raw, "utf8");
    if (rawBytes > LOG_MAX_BODY_BYTES) {
      return `[response omitted, ${rawBytes} bytes]`;
    }
    return formatPayloadText(raw, contentType);
  } catch {
    return "[unreadable response]";
  }
}

function getLogLevel(status: number): "INFO " | "WARN " | "ERROR" {
  if (status >= 500) return "ERROR";
  if (status >= 400) return "WARN ";
  return "INFO ";
}

/**
 * 全局 HTTP 请求/响应控制台日志中间件
 * 在路由执行前打印请求方法、路径、参数，执行后打印状态码、耗时与响应体。
 */
export async function requestLoggerMiddleware(c: Context, next: Next) {
  if (c.req.method === "OPTIONS") {
    await next();
    return;
  }

  const start = Date.now();
  const url = new URL(c.req.url);
  const method = c.req.method;
  const pathname = url.pathname;
  const rawRequestId = c.req.header("x-request-id")?.trim() || "";
  const requestId = /^[A-Za-z0-9._-]{1,64}$/.test(rawRequestId)
    ? rawRequestId
    : randomUUID().slice(0, 8);
  const isSilentDocRead =
    (method === "GET" || method === "HEAD") && LOG_SKIP_DOC_PATHS.has(pathname);

  if (isSilentDocRead) {
    try {
      await next();
    } catch (error) {
      const duration = Date.now() - start;
      const message = sanitizeLogText(
        error instanceof Error ? error.message : String(error),
      );
      console.error(
        `${formatLocalTimestamp()} [ERROR]: [${requestId} ${method} ${pathname}]<-[耗时:${duration}ms 异常:${message}]`,
      );
      throw error;
    }

    // 正常只读文档访问（2xx/3xx）保持静默；鉴权失败、限流或服务端错误（4xx/5xx）仍保留审计日志
    const status = c.res.status;
    if (status < 400) {
      return;
    }
    const duration = Date.now() - start;
    const level = getLogLevel(status);
    const responseText = await readResponsePayload(c.res);
    const logFn = status >= 500 ? console.error : console.warn;
    logFn(
      `${formatLocalTimestamp()} [${level}]: [${requestId} ${method} ${pathname}]<-[状态:${status} 耗时:${duration}ms 响应:${responseText}]`,
    );
    return;
  }

  const paramsText = await readRequestParams(c, url);

  console.log(
    `${formatLocalTimestamp()} [INFO ]: [${requestId} ${method} ${pathname}]->[参数:${paramsText}]`,
  );

  try {
    await next();
  } catch (error) {
    const duration = Date.now() - start;
    const message = sanitizeLogText(
      error instanceof Error ? error.message : String(error),
    );
    console.error(
      `${formatLocalTimestamp()} [ERROR]: [${requestId} ${method} ${pathname}]<-[耗时:${duration}ms 异常:${message}]`,
    );
    throw error;
  }

  const duration = Date.now() - start;
  const status = c.res.status;
  const level = getLogLevel(status);
  const responseText = await readResponsePayload(c.res);
  const logFn = status >= 500 ? console.error : status >= 400 ? console.warn : console.log;

  logFn(
    `${formatLocalTimestamp()} [${level}]: [${requestId} ${method} ${pathname}]<-[状态:${status} 耗时:${duration}ms 响应:${responseText}]`,
  );
}
