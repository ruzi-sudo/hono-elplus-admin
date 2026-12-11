const secretKey =
  /password|passwd|pwd|token|secret|authorization|cookie|apikey|credential|privatekey/i;

/** Bounded structural redaction for logs; arbitrary strings are not trusted driver diagnostics. */
export function redactLog(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[depth limit]";
  if (typeof value === "string")
    return value
      .slice(0, 2048)
      .replace(/\b(?:redis|rediss|mysql|https?):\/\/[^\s]+/gi, "[URL REDACTED]")
      .replace(/\bBearer\s+[^\s]+/gi, "Bearer [REDACTED]");
  if (Array.isArray(value)) return value.slice(0, 50).map(item => redactLog(item, depth + 1));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .slice(0, 50)
        .map(([key, item]) => [
          key,
          secretKey.test(key.replace(/[-_]/g, "")) ? "[REDACTED]" : redactLog(item, depth + 1)
        ])
    );
  return value;
}

/** Serialize a stable event, without ever serializing a raw Error or its message/stack. */
export function logEvent(
  service: string,
  event: string,
  level: "info" | "warn" | "error",
  fields: Record<string, unknown> = {}
): void {
  const payload = {
    ...(redactLog(fields) as object),
    time: new Date().toISOString(),
    service,
    event,
    level
  };
  const line = JSON.stringify(payload);
  (level === "error" ? console.error : console.log)(line);
}
