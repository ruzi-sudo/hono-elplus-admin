import { loadWorkspaceEnv } from "../../../scripts/load-env.mjs";
import { createTaskQueue, readQueueConfig } from "@hono-elplus-admin/queue";
import { fileURLToPath } from "node:url";

loadWorkspaceEnv(fileURLToPath(new URL("../", import.meta.url)));
const config = readQueueConfig();
const queue = createTaskQueue("default", config);
queue.on("error", () => {});
const deadline = setTimeout(() => process.exit(1), 3000);
try {
  const workers = await queue.getWorkers();
  process.exitCode = workers.length > 0 ? 0 : 1;
} catch {
  process.exitCode = 1;
} finally {
  await queue.close();
  clearTimeout(deadline);
}
