import fs from "node:fs";
import path from "node:path";

/** Move Turbo's per-package output logs into the workspace's local log directory. */
export function collectTurboLogs(root: string, logDirectory: string, runId: string): void {
  for (const category of ["apps", "packages"]) {
    const directory = path.join(root, category);
    if (!fs.existsSync(directory)) continue;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const taskLogDirectory = path.join(directory, entry.name, ".turbo");
      if (!fs.existsSync(taskLogDirectory)) continue;
      for (const file of fs.readdirSync(taskLogDirectory)) {
        if (!/^turbo-.*\.log$/.test(file)) continue;
        const destination = path.join(logDirectory, "tasks", `${category}-${entry.name}`);
        fs.mkdirSync(destination, { recursive: true });
        fs.renameSync(
          path.join(taskLogDirectory, file),
          path.join(destination, `${runId}-${file}`)
        );
      }
      if (fs.readdirSync(taskLogDirectory).length === 0) fs.rmdirSync(taskLogDirectory);
    }
  }
}
