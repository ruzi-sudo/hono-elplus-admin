import type { Context, Next } from "hono";
import { logEvent, readLogBody, redactLog } from "@hono-elplus-admin/shared";
import { getClientIp } from "../service/ip.service";
import { getDb } from "@hono-elplus-admin/db";
import { sysSystemLogs, sysSystemLogDetails } from "@hono-elplus-admin/db/schema";
import { runBackgroundTask } from "../service/background-tasks";

async function safeBody(message: Request | Response): Promise<string | null> {
  if (!message.headers.get("content-type")?.toLowerCase().includes("application/json")) return null;
  const raw = await readLogBody(message.body);
  if (!raw) return null;
  try {
    return JSON.stringify(redactLog(JSON.parse(raw)));
  } catch {
    return "[non-JSON body omitted]";
  }
}

function safeHeaders(headers: Headers): string {
  // Positive allowlist prevents future authentication headers from silently leaking.
  const selected: Record<string, string> = {};
  for (const key of ["content-type", "content-length", "accept-language", "x-request-id"]) {
    const value = headers.get(key);
    if (value) selected[key] = value.slice(0, 256);
  }
  return JSON.stringify(redactLog(selected));
}

/** Global audit of mutations and rejected requests; failure is observable without changing business results. */
export async function systemLogMiddleware(c: Context, next: Next) {
  if (c.req.method === "OPTIONS" || /\/(?:health|ready|docs)(?:\/|$)/.test(c.req.path)) {
    await next();
    return;
  }
  const started = performance.now();
  const mutation = !["GET", "HEAD"].includes(c.req.method);
  const requestBody =
    mutation && Number(c.req.header("content-length") ?? 0) <= 2 * 1024 * 1024
      ? safeBody(c.req.raw.clone())
      : Promise.resolve(mutation ? "[body omitted: request limit]" : null);
  let thrown: unknown;
  try {
    await next();
  } catch (error) {
    thrown = error;
    throw error;
  } finally {
    // Audit failed requests too; retain the global error handler as the response owner.
    if (thrown && mutation) {
      const user = c.get("user") as { userId?: number; username?: string } | undefined;
      logEvent("server", "audit.request_failed", "warn", {
        requestId: c.get("requestId"),
        method: c.req.method,
        path: c.req.path,
        actorId: user?.userId ?? 0
      });
    }
  }
  // Do not create recursive audit entries for successfully reading audit logs.
  if (!mutation && c.res.status < 400) return;
  const user = c.get("user") as { userId?: number; username?: string } | undefined;
  const requestId = String(c.get("requestId") ?? "");
  const response = c.res.clone();
  const fields = {
    userId: user?.userId ?? 0,
    username: user?.username ?? "anonymous",
    module: c.req.path.replace(/^\/api\/?/, "").split("/")[0] || "system",
    operation: `${c.req.method} ${c.req.path}`.slice(0, 255),
    requestUrl: c.req.path,
    requestMethod: c.req.method,
    ip: getClientIp(c),
    status: c.res.status < 400 ? 1 : 0,
    takesTime: Math.round(performance.now() - started),
    createdAt: new Date()
  };
  runBackgroundTask(
    "audit.write_failed",
    async () => {
      const [requestText, responseText] = await Promise.all([requestBody, safeBody(response)]);
      const db = await getDb();
      await db.transaction(async tx => {
        const [result] = await tx.insert(sysSystemLogs).values({
          ...fields,
          requestParams: requestText?.slice(0, 500),
          responseData: responseText?.slice(0, 2000)
        });
        await tx.insert(sysSystemLogDetails).values({
          logId: Number(result.insertId),
          requestBody: requestText,
          responseBody: responseText,
          requestHeaders: safeHeaders(c.req.raw.headers),
          responseHeaders: safeHeaders(response.headers),
          traceId: requestId,
          requestTime: new Date()
        });
      });
    },
    {
      requestId,
      method: c.req.method,
      path: c.req.path,
      actorId: user?.userId ?? 0
    }
  );
}
