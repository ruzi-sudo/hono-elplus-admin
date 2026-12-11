import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { prepareDockerData, resetDockerData } from "./docker-data.ts";

const ROOT_DIR = fileURLToPath(new URL("../", import.meta.url));
const COMPOSE_DIR = path.join(ROOT_DIR, "docker");
const COMPOSE_FILE = path.join(COMPOSE_DIR, "docker-compose.yml");

type DockerAction = "start" | "up" | "restart" | "stop" | "down" | "status" | "logs" | "reset";

/**
 * 校验 Docker CLI、Compose 文件与 Docker Engine 运行状态
 */
function ensureDockerReady(): void {
  if (!fs.existsSync(COMPOSE_FILE)) {
    console.error(`[docker] Compose file not found: ${COMPOSE_FILE}`);
    process.exit(1);
  }

  const info = spawnSync("docker", ["info"], { stdio: "ignore" });
  if (info.error) {
    console.error("[docker] docker command not found. Please install Docker Desktop first.");
    process.exit(1);
  }
  if (info.status !== 0) {
    console.error("[docker] Docker Engine is not running. Please start Docker Desktop first.");
    process.exit(1);
  }
}

/**
 * 跨平台执行 docker compose 管理命令（替代原 manage-docker.ps1 与 up-docker.sh）
 */
function runDockerCompose(action: DockerAction, withBuild: boolean): void {
  const composeArgs = [
    "compose",
    ...(fs.existsSync(path.join(COMPOSE_DIR, ".env"))
      ? ["--env-file", path.join(COMPOSE_DIR, ".env")]
      : []),
    "--project-directory",
    COMPOSE_DIR,
    "-f",
    COMPOSE_FILE
  ];
  const confirmed = process.argv.includes("--confirm-delete-data");
  if (action === "reset" && !confirmed)
    throw new Error("Docker reset deletes data; pass --confirm-delete-data explicitly");
  if (["start", "up", "restart"].includes(action)) {
    const config = spawnSync("docker", [...composeArgs, "config", "--format", "json"], {
      encoding: "utf8"
    });
    if (config.status !== 0) throw new Error("Unable to resolve Compose project safely");
    const project = JSON.parse(config.stdout).name;
    if (!project) throw new Error("Compose project name is missing");
    const volumes = spawnSync(
      "docker",
      [
        "volume",
        "ls",
        "--filter",
        `label=com.docker.compose.project=${project}`,
        "--format",
        "{{.Name}}"
      ],
      {
        encoding: "utf8"
      }
    );
    if (volumes.status !== 0) throw new Error("Unable to inspect Docker volumes safely");
    prepareDockerData(ROOT_DIR, (volumes.stdout ?? "").split(/\r?\n/).filter(Boolean));
  }
  const actionArgsMap: Record<DockerAction, string[]> = {
    start: withBuild ? ["up", "-d", "--build", "--wait"] : ["up", "-d", "--wait"],
    up: ["up", "-d", "--wait"],
    restart: withBuild
      ? ["up", "-d", "--force-recreate", "--build", "--wait"]
      : ["up", "-d", "--force-recreate", "--wait"],
    stop: ["stop"],
    down: ["down"],
    status: ["ps", "-a"],
    logs: ["logs", "-f", "--tail=100"],
    reset: ["down"]
  };

  const args = [...composeArgs, ...actionArgsMap[action]];
  console.log(`[docker] Running: docker ${args.join(" ")}`);
  const result = spawnSync("docker", args, {
    cwd: COMPOSE_DIR,
    stdio: "inherit"
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
  if (action === "reset") resetDockerData(ROOT_DIR, confirmed);
}

const rawAction = (process.argv[2] ?? "start") as DockerAction;
const withBuild = process.argv.includes("--build") || process.argv.includes("-b");
const supportedActions: DockerAction[] = [
  "start",
  "up",
  "restart",
  "stop",
  "down",
  "status",
  "logs",
  "reset"
];

if (!supportedActions.includes(rawAction)) {
  console.error(
    `[docker] Unknown action "${rawAction}". Supported: ${supportedActions.join(", ")}`
  );
  process.exit(1);
}

ensureDockerReady();
runDockerCompose(rawAction, withBuild);
