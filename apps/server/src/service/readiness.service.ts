import { probeDatabase } from "@hono-elplus-admin/db";
import { getRedisClient } from "./redis.service";
import { ServiceUnavailableException } from "../common/exception";

let dependencyProbe: Promise<unknown> | null = null;

/** Bounded dependency probe; liveness remains independent of dependency availability. */
export async function checkReadiness(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    dependencyProbe ??= Promise.all([
      probeDatabase(),
      (async () => (await getRedisClient()).ping())()
    ]).finally(() => {
      dependencyProbe = null;
    });
    await Promise.race([
      dependencyProbe,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new ServiceUnavailableException());
        }, 2000);
      })
    ]);
  } catch (error) {
    if (error instanceof ServiceUnavailableException) throw error;
    throw new ServiceUnavailableException(undefined, error);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
