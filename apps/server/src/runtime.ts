import { app } from "./routes/app.route";
import { checkStartupDependencies } from "./service/startup.service";
import { closeRedisConnections, startCredentialExpirationListener } from "./service/redis.service";
import { drainBackgroundTasks } from "./service/background-tasks";
import { env } from "./env";

/** Management API without opening a listener or registering process signal handlers. */
export { app };

/** Verify dependencies before a composite host accepts traffic. */
export async function startManagementRuntime(): Promise<void> {
  await checkStartupDependencies();
  if (env.ENABLE_REDIS_EXPIRATION_LISTENER) void startCredentialExpirationListener();
}

/** Drain best-effort work before closing management connections; host owns the shared DB pool. */
export async function closeManagementRuntime(): Promise<void> {
  await drainBackgroundTasks();
  await closeRedisConnections();
}
