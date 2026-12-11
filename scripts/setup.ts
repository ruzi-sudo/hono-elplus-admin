import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import process from "node:process";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { parseArgs, parseEnv } from "node:util";
import { readWorkspaceEnv } from "./load-env.mjs";

const ROOT_DIR = fileURLToPath(new URL("../", import.meta.url));
const LOCAL_DIR = path.join(ROOT_DIR, ".local");
const SERVER_DIR = path.join(ROOT_DIR, "apps/server");
const PNPM_CMD = "pnpm";

type DbMode = "docker" | "external";

interface SetupOptions {
  db: DbMode;
  force: boolean;
  skipDocker: boolean;
  skipSeed: boolean;
  adminUser: string;
  adminEmail: string;
  adminPassword: string;
}

function parseEnvKeys(filePath: string): string[] {
  if (!fs.existsSync(filePath)) return [];
  return Object.keys(parseEnv(fs.readFileSync(filePath, "utf8")));
}

/**
 * 检查各责任目录配置的字段完整性。
 */
function runCheck(): void {
  for (const directory of ["apps/web", "apps/server", "apps/openapi", "docker"]) {
    const target = path.join(ROOT_DIR, directory);
    const { values, files } = readWorkspaceEnv(target);
    const missing = parseEnvKeys(path.join(target, ".env.example")).filter(
      key => values[key] === undefined
    );
    if (missing.length) {
      console.error(`[setup:check] ${directory} 缺少: ${missing.join(", ")}`);
      process.exitCode = 1;
    } else {
      console.log(
        `[setup:check] OK (${files.map(file => path.relative(ROOT_DIR, file)).join(", ") || directory + ": process environment"})`
      );
    }
  }
}

/**
 * 清除初始化状态；仅在显式确认时重置 Docker 数据卷。
 */
function runReset(argv: string[]): void {
  const stateFile = path.join(LOCAL_DIR, "setup-state.json");
  if (fs.existsSync(stateFile)) fs.rmSync(stateFile);
  console.log("[setup:reset] 已清理初始化状态；环境配置、密钥和数据均保留。");
  if (argv.includes("--with-docker")) {
    const res = spawnSync(
      process.execPath,
      [
        "--experimental-strip-types",
        path.join(ROOT_DIR, "scripts", "docker.ts"),
        "reset",
        ...(argv.includes("--confirm-delete-data") ? ["--confirm-delete-data"] : [])
      ],
      { cwd: ROOT_DIR, stdio: "inherit" }
    );
    if (res.status !== 0) process.exit(res.status ?? 1);
  }
  console.log("[setup:reset] 重置完成，可重新执行 pnpm dev:setup。");
}

function parseCliArgs(argv: string[]): Partial<SetupOptions> {
  const { values } = parseArgs({
    args: argv,
    options: {
      db: { type: "string" },
      "admin-user": { type: "string" },
      "admin-email": { type: "string" },
      "admin-password": { type: "string" },
      force: { type: "boolean", short: "f" },
      "skip-docker": { type: "boolean" },
      "skip-seed": { type: "boolean" }
    },
    strict: true,
    allowPositionals: false
  });
  const result: Partial<SetupOptions> = {
    force: values.force,
    skipDocker: values["skip-docker"],
    skipSeed: values["skip-seed"]
  };
  if (values.db === "docker" || values.db === "external") result.db = values.db;
  if (values["admin-user"] !== undefined) result.adminUser = values["admin-user"];
  if (values["admin-email"] !== undefined) result.adminEmail = values["admin-email"];
  if (values["admin-password"] !== undefined) result.adminPassword = values["admin-password"];
  return result;
}

/** Generate cryptographically random template secrets. */
const randomHex = (bytes: number) => crypto.randomBytes(bytes).toString("hex");

function hydrateEnvTemplate(content: string, dbPassword: string): string {
  return content
    .replace(/^DB_PASSWORD=.*$/m, `DB_PASSWORD=${dbPassword}`)
    .replace(/^OPENAPI_API_KEYS=.*$/m, `OPENAPI_API_KEYS=${randomHex(24)}`)
    .replace(/^BETTER_AUTH_SECRET=.*$/m, `BETTER_AUTH_SECRET=${randomHex(32)}`);
}

function assertSpawnSucceeded(result: ReturnType<typeof spawnSync>, label: string): void {
  if (result.error || result.status !== 0) {
    throw new Error(
      `${label} failed${result.error ? `: ${result.error.message}` : ` (exit ${result.status ?? "unknown"})`}`
    );
  }
}

async function waitForTcpPort(host: string, port: number, timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await checkTcpPort(host, port)) return;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for ${host}:${port}`);
}

async function runInit(argv: string[]): Promise<void> {
  const cli = parseCliArgs(argv);
  const isInteractive = process.stdin.isTTY;
  const rl = isInteractive
    ? readline.createInterface({ input: process.stdin, output: process.stdout })
    : null;

  try {
    let dbMode: DbMode = cli.db ?? "docker";
    let force = cli.force ?? false;
    let adminUser = cli.adminUser ?? "admin";
    let adminEmail = cli.adminEmail ?? "admin@pureadmin.cn";
    let adminPassword = cli.adminPassword ?? process.env.SEED_ADMIN_PASSWORD ?? "admin123";

    if (rl) {
      if (!cli.db) {
        const a = (await rl.question("数据库模式 [docker / external] (默认 docker): ")).trim();
        if (a === "external" || a === "docker") dbMode = a;
      }
      if (!cli.skipSeed && !cli.adminUser) {
        const u = (await rl.question(`管理员用户名 (默认 ${adminUser}): `)).trim();
        if (u) adminUser = u;
      }
      if (!cli.skipSeed && !cli.adminEmail) {
        const e = (await rl.question(`管理员邮箱 (默认 ${adminEmail}): `)).trim();
        if (e) adminEmail = e;
      }
      if (!cli.skipSeed && !cli.adminPassword) {
        const p = (await rl.question("管理员密码 (默认 admin123): ")).trim();
        if (p) adminPassword = p;
      }
    }

    if (
      !cli.skipSeed &&
      (adminPassword.length < 6 ||
        adminPassword.length > 128 ||
        (process.env.NODE_ENV === "production" && adminPassword === "admin123"))
    ) {
      throw new Error("管理员密码至少 6 位；生产环境必须显式提供非默认密码。");
    }
    fs.mkdirSync(LOCAL_DIR, { recursive: true });
    const source = { ...process.env };
    const generatedFiles: string[] = [];
    // Reuse existing effective credentials when only one side of local setup is missing.
    const serverValues = readWorkspaceEnv(SERVER_DIR, source).values;
    const dockerValues = readWorkspaceEnv(path.join(ROOT_DIR, "docker"), source).values;
    const dbPassword = serverValues.DB_PASSWORD ?? dockerValues.DB_PASSWORD ?? randomHex(18);
    for (const directory of [
      "apps/web",
      "apps/server",
      "apps/openapi",
      ...(dbMode === "docker" ? ["docker"] : [])
    ]) {
      const target = path.join(ROOT_DIR, directory);
      const targetFile = path.join(target, ".env");
      if (!fs.existsSync(targetFile)) {
        fs.writeFileSync(
          targetFile,
          hydrateEnvTemplate(
            fs.readFileSync(path.join(target, ".env.example"), "utf8"),
            dbPassword
          ),
          { encoding: "utf8", flag: "wx" }
        );
        generatedFiles.push(path.relative(ROOT_DIR, targetFile));
        console.log(`[setup] 已生成 ${path.relative(ROOT_DIR, targetFile)}`);
      }
    }
    const { values: serverEnv, files: serverFiles } = readWorkspaceEnv(SERVER_DIR, source);
    if (!cli.skipSeed && serverEnv.NODE_ENV === "production" && adminPassword === "admin123") {
      throw new Error("生产环境必须显式提供非默认管理员密码。");
    }
    if (dbMode === "docker" && serverEnv.DB_USER && serverEnv.DB_USER !== "root") {
      throw new Error("本地 Docker 初始化使用 root；自定义数据库用户请选择 external 模式。");
    }
    if (force) {
      console.log("[setup] 已有配置保持不变（--force 不轮换密钥或数据库密码）。");
    }

    if (dbMode === "docker" && !cli.skipDocker) {
      const dockerResult = spawnSync(
        process.execPath,
        ["--experimental-strip-types", path.join(ROOT_DIR, "scripts", "docker.ts"), "up"],
        { cwd: ROOT_DIR, stdio: "inherit", env: source }
      );
      assertSpawnSucceeded(dockerResult, "Docker startup");
      await waitForTcpPort(serverEnv.DB_HOST || "127.0.0.1", Number(serverEnv.DB_PORT) || 3306);
      const redis = new URL(serverEnv.REDIS_URL || "redis://127.0.0.1:6379");
      await waitForTcpPort(redis.hostname, Number(redis.port) || 6379);
    }

    if (!cli.skipSeed) {
      const deadline = Date.now() + (dbMode === "docker" && !cli.skipDocker ? 60_000 : 0);
      let protocolResult: ReturnType<typeof spawnSync>;
      do {
        protocolResult = spawnSync(
          process.execPath,
          ["--experimental-strip-types", path.join(ROOT_DIR, "scripts", "check-services.ts")],
          { cwd: ROOT_DIR, stdio: "pipe", env: source }
        );
        if (protocolResult.status === 0 || Date.now() >= deadline) break;
        await new Promise(resolve => setTimeout(resolve, 1000));
      } while (Date.now() < deadline);
      assertSpawnSucceeded(protocolResult, "Database/Redis protocol check");
      const seedResult = spawnSync(
        process.execPath,
        ["--experimental-strip-types", path.join(ROOT_DIR, "scripts", "db.ts"), "seed"],
        {
          cwd: ROOT_DIR,
          stdio: "inherit",
          env: {
            ...source,
            SEED_ADMIN_USERNAME: adminUser,
            SEED_ADMIN_EMAIL: adminEmail,
            SEED_ADMIN_PASSWORD: adminPassword
          }
        }
      );
      assertSpawnSucceeded(seedResult, "Administrator seed");
      console.log(`[setup] 管理员账号: ${adminUser}；已有账号保留原密码，不会重置。`);
      console.log(
        adminPassword === "admin123"
          ? "[setup] 若为首次创建且未自定义密码，使用 README「本地初始化账号」中的默认密码；请登录后立即修改。"
          : "[setup] 若为首次创建，使用本次提供的自定义密码。密码不写入状态文件。"
      );
    }

    fs.writeFileSync(
      path.join(LOCAL_DIR, "setup-state.json"),
      JSON.stringify(
        {
          dbMode,
          envFiles: serverFiles.map(file => path.relative(ROOT_DIR, file)),
          generatedFiles,
          adminUser,
          adminEmail,
          steps: {
            docker: dbMode === "docker" && !cli.skipDocker ? "started" : "skipped",
            services: cli.skipSeed ? "not-verified" : "verified",
            administrator: cli.skipSeed ? "skipped" : "verified"
          },
          initializedAt: new Date().toISOString()
        },
        null,
        2
      ) + "\n",
      "utf8"
    );
    console.log(
      cli.skipSeed
        ? "[setup] 配置准备完成；已跳过管理员 Seed，依赖和账号尚未验收。"
        : "[setup] 初始化完成：依赖协议检查与管理员 Seed 已通过。"
    );
    console.log("[setup] 可用 pnpm dev:setup doctor 检查 MySQL 和 Redis 连接。");
  } finally {
    rl?.close();
  }
}

function checkTcpPort(host: string, port: number, timeoutMs = 800): Promise<boolean> {
  return new Promise(resolve => {
    const socket = net.createConnection({ host, port });
    const done = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
}

/**
 * 检查工具与 Server 依赖协议，不输出配置值。
 */
async function runDoctor(): Promise<void> {
  const { files } = readWorkspaceEnv(SERVER_DIR);
  console.log("=== Hono ElPlus Admin 环境体检 ===");
  const minimumNode = [22, 0, 0];
  const nodeVersion = process.versions.node.split(".").map(Number);
  const nodeSupported = minimumNode.every(
    (part, index) =>
      nodeVersion.slice(0, index).some((value, previous) => value > minimumNode[previous]) ||
      nodeVersion[index] >= part
  );
  console.log(
    `[${nodeSupported ? "OK" : "FAIL"}] Node.js: v${process.versions.node} (要求 >= 22.0.0)`
  );
  if (!nodeSupported) process.exitCode = 1;

  const pnpmCli = process.env.npm_execpath;
  const pnpmScript = !!pnpmCli && /\.[cm]?js$/i.test(pnpmCli);
  const pnpmRes = spawnSync(
    pnpmScript ? process.execPath : (pnpmCli ?? PNPM_CMD),
    [...(pnpmScript ? [pnpmCli!] : []), "-v"],
    { encoding: "utf8", shell: !pnpmCli && process.platform === "win32" }
  );
  const pnpmVer = pnpmRes.stdout?.trim() || "not found";
  console.log(`[${pnpmRes.status === 0 ? "OK" : "FAIL"}] pnpm: ${pnpmVer}`);
  if (pnpmRes.status !== 0) process.exitCode = 1;

  console.log(
    `[OK] Env File: ${files.map(file => path.relative(ROOT_DIR, file)).join(", ") || "process environment"}`
  );

  const dockerRes = spawnSync("docker", ["info"], { stdio: "ignore" });
  console.log(
    `[${dockerRes.status === 0 ? "OK" : "WARN"}] Docker Engine: ${dockerRes.status === 0 ? "running" : "not running"}`
  );

  const protocol = spawnSync(
    process.execPath,
    ["--experimental-strip-types", path.join(ROOT_DIR, "scripts", "check-services.ts")],
    { cwd: ROOT_DIR, stdio: "inherit" }
  );
  if (protocol.status !== 0) process.exitCode = 1;

  const ignoreCaseRes = spawnSync("git", ["config", "--get", "core.ignorecase"], {
    encoding: "utf8"
  });
  const ignoreCase = ignoreCaseRes.stdout?.trim();
  if (ignoreCase === "true") {
    console.log(
      "[WARN] Git core.ignorecase=true（Windows 默认）：改文件名大小写请务必用 git mv，防止 Linux CI 报错"
    );
  } else {
    console.log("[OK] Git core.ignorecase: false");
  }
}

const sub = process.argv[2];
if (sub === "check") {
  runCheck();
} else if (sub === "reset") {
  runReset(process.argv.slice(3));
} else if (sub === "doctor") {
  await runDoctor();
} else {
  await runInit(sub === "init" ? process.argv.slice(3) : process.argv.slice(2));
}
