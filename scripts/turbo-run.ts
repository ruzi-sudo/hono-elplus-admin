import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { collectTurboLogs } from "./turbo-logs.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(path.join(root, "package.json"));
const turbo = require.resolve("turbo/bin/turbo");
const logDirectory = path.join(root, ".local", "turbo", "logs");
const runId = `run-${new Date().toISOString().replaceAll(":", "-")}-${process.pid}`;

fs.mkdirSync(logDirectory, { recursive: true });
collectTurboLogs(root, logDirectory, "previous");
const logFile = path.join(logDirectory, `${runId}.json`);
const result = spawnSync(
  process.execPath,
  [turbo, ...process.argv.slice(2), "--log-file", logFile],
  { cwd: root, stdio: "inherit" }
);

if (result.error) throw result.error;

collectTurboLogs(root, logDirectory, runId);

process.exit(result.status ?? 1);
