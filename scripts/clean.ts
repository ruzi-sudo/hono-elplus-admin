import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DIR = fileURLToPath(new URL("../", import.meta.url));
const TARGETS = [
  ".local/turbo/cache",
  "apps/web/dist",
  "apps/server/dist",
  "apps/openapi/dist",
  "packages/db/dist",
  "packages/shared/dist",
  "packages/api/dist"
];

/**
 * 跨平台清理构建产物与 Turbo 缓存
 */
function cleanWorkspace(): void {
  let removed = 0;
  for (const relPath of TARGETS) {
    const absPath = path.join(ROOT_DIR, relPath);
    if (fs.existsSync(absPath)) {
      fs.rmSync(absPath, { recursive: true, force: true });
      console.log(`[clean] Removed ${relPath}`);
      removed++;
    }
  }
  console.log(`[clean] Done. Removed ${removed} target(s).`);
}

cleanWorkspace();
