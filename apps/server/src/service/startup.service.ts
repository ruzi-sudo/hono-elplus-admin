import { probeDatabase } from "@hono-elplus-admin/db";
import { env, maskConnectionUrl } from "../env";
import { getRedisClient } from "./redis.service";

function failureReason(error: unknown, depth = 0): string {
  if (!error || typeof error !== "object" || depth > 4) return "unavailable";
  const { code, cause, errors } = error as { code?: string; cause?: unknown; errors?: unknown[] };
  const reasons: Record<string, string> = {
    ECONNREFUSED: "connection refused",
    ETIMEDOUT: "connection timed out",
    ENOTFOUND: "host not found",
    ER_ACCESS_DENIED_ERROR: "authentication failed",
    WRONGPASS: "authentication failed",
    ER_BAD_DB_ERROR: "database does not exist"
  };
  return (
    reasons[code ?? ""] ??
    (cause
      ? failureReason(cause, depth + 1)
      : errors?.length
        ? failureReason(errors[0], depth + 1)
        : "unavailable")
  );
}

/** Check required dependencies before accepting requests; report only reviewed diagnostic fields. */
export async function checkStartupDependencies(
  probes = [
    { name: "MySQL", address: `${env.DB_HOST}:${env.DB_PORT}`, run: probeDatabase },
    {
      name: "Redis",
      address: maskConnectionUrl(env.REDIS_URL),
      run: async () => {
        if ((await (await getRedisClient()).ping()) !== "PONG") throw new Error("Unavailable");
      }
    }
  ],
  timeoutMs = 6000
): Promise<void> {
  const failures = await Promise.all(
    probes.map(async probe => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          Promise.resolve().then(probe.run),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject({ code: "ETIMEDOUT" }), timeoutMs);
          })
        ]);
        return null;
      } catch (error) {
        return `${probe.name} (${probe.address}): ${failureReason(error)}`;
      } finally {
        clearTimeout(timer);
      }
    })
  );
  const failed = failures.filter(Boolean);
  if (failed.length) throw new Error(failed.join("; "));
}
