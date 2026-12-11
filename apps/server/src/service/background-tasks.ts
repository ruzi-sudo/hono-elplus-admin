import { logEvent } from "@hono-elplus-admin/shared";

const pending = new Set<Promise<void>>();

/** Track best-effort work and report failures safely. This is not a durable queue. */
export function runBackgroundTask(
  event: string,
  work: () => Promise<unknown>,
  fields: Record<string, unknown> = {}
): void {
  const task = Promise.resolve()
    .then(work)
    .then(() => {})
    .catch(() => logEvent("server", event, "error", fields))
    .finally(() => pending.delete(task));
  pending.add(task);
}

/** Wait for tracked work within a deadline before closing its dependencies. */
export async function drainBackgroundTasks(timeoutMs = 5000): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const completed = await Promise.race([
    (async () => {
      while (pending.size) await Promise.all(pending);
      return true;
    })(),
    new Promise<false>(resolve => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    })
  ]);
  clearTimeout(timer);
  if (!completed) logEvent("server", "background.drain_timeout", "warn", { pending: pending.size });
  return completed;
}
