import { execFile, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { createServer } from "node:net";
import { createRequire } from "node:module";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const scope = `integration-${randomUUID().replaceAll("-", "")}`;
const mysqlContainer = `integration-mysql-${scope}`;
const redisContainer = `integration-redis-${scope}`;
const owned: string[] = [];
const services: ChildProcess[] = [];
const e2e = process.argv.includes("--e2e");
const abort = new AbortController();
const interrupt = () => abort.abort();
process.once("SIGINT", interrupt);
process.once("SIGTERM", interrupt);

async function docker(args: string[], signal?: AbortSignal) {
  return (await exec("docker", args, { timeout: 30000, signal })).stdout.trim();
}

async function ready(container: string, command: string[]) {
  for (let attempt = 0; attempt < 45; attempt++) {
    abort.signal.throwIfAborted();
    try {
      await docker(["exec", container, ...command], abort.signal);
      return;
    } catch (error) {
      if (attempt === 44 || abort.signal.aborted) throw error;
      if (attempt % 10 === 0) console.log(`[integration] Waiting for ${container}`);
      await delay(1000, undefined, { signal: abort.signal });
    }
  }
}

async function port(container: string, internal: string) {
  const [resource] = JSON.parse(await docker(["inspect", container], abort.signal));
  const [binding] = resource.NetworkSettings.Ports[internal];
  if (binding.HostIp !== "127.0.0.1") throw new Error("Integration port must bind loopback");
  return binding.HostPort as string;
}

async function run(file: string, env: NodeJS.ProcessEnv, test = false) {
  console.log(`[integration] ${file} (${env.DB_NAME})`);
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ["--import", "tsx", ...(test ? ["--test"] : []), `tests/integration/${file}`],
      {
        cwd: join(root, "apps", "server"),
        env,
        stdio: "inherit",
        signal: abort.signal,
        timeout: 90000
      }
    );
    child.once("error", reject);
    child.once("exit", code =>
      code === 0 ? resolve() : reject(new Error(`${file} failed (${code})`))
    );
  });
}

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Failed to reserve test port");
  await new Promise<void>((resolve, reject) =>
    server.close(error => (error ? reject(error) : resolve()))
  );
  return address.port;
}

async function httpReady(url: string, child: ChildProcess) {
  for (let attempt = 0; attempt < 60; attempt++) {
    abort.signal.throwIfAborted();
    if (child.exitCode !== null || child.signalCode !== null)
      throw new Error("Test service exited before readiness");
    try {
      const response = await fetch(url, {
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(2000)])
      });
      if (response.ok) return;
    } catch {
      abort.signal.throwIfAborted();
    }
    if (attempt % 10 === 0) console.log(`[integration] Waiting for ${url}`);
    await delay(500, undefined, { signal: abort.signal });
  }
  throw new Error(`Test service did not become ready: ${url}`);
}

async function browserAcceptance(env: NodeJS.ProcessEnv) {
  const apiPort = await freePort();
  let webPort = await freePort();
  while (webPort === apiPort) webPort = await freePort();
  let openapiPort = await freePort();
  while ([apiPort, webPort].includes(openapiPort)) openapiPort = await freePort();
  const openapiURL = `http://127.0.0.1:${openapiPort}`;
  const openapiKey = randomUUID();
  const baseURL = `http://127.0.0.1:${webPort}`;
  Object.assign(env, {
    PORT: String(apiPort),
    BETTER_AUTH_URL: `http://127.0.0.1:${apiPort}`,
    CORS_ORIGINS: baseURL,
    VITE_PORT: String(webPort),
    API_PROXY_TARGET: `http://127.0.0.1:${apiPort}`,
    VITE_ROUTER_HISTORY: "h5",
    VITE_PUBLIC_PATH: "/",
    VITE_HIDE_HOME: "false",
    VITE_HIDE_LOGIN: "false",
    VITE_CDN: "false",
    VITE_COMPRESSION: "none",
    E2E_BASE_URL: baseURL,
    OPENAPI_PORT: String(openapiPort),
    OPENAPI_API_KEYS: openapiKey,
    E2E_OPENAPI_URL: openapiURL,
    E2E_OPENAPI_KEY: openapiKey,
    E2E_ADMIN_USERNAME: env.SEED_ADMIN_USERNAME,
    E2E_ADMIN_PASSWORD: env.SEED_ADMIN_PASSWORD
  });
  const start = (args: string[], cwd: string) => {
    const child = spawn(process.execPath, args, { cwd, env, stdio: "inherit" });
    services.push(child);
    child.on("error", () => abort.abort());
    return child;
  };
  const serverDir = join(root, "apps", "server");
  const webDir = join(root, "apps", "web");
  const api = start(["--import", "tsx", "src/bootstrap.ts"], serverDir);
  await httpReady(`http://127.0.0.1:${apiPort}/api/ready`, api);
  const openapi = start(["--import", "tsx", "src/bootstrap.ts"], join(root, "apps", "openapi"));
  await httpReady(`${openapiURL}/v1/health`, openapi);
  const webRequire = createRequire(join(webDir, "package.json"));
  const vite = join(webRequire.resolve("vite/package.json"), "..", "bin", "vite.js");
  const web = start(
    [vite, "--host", "127.0.0.1", "--port", String(webPort), "--strictPort", "--mode", "test"],
    webDir
  );
  await httpReady(baseURL, web);
  const rootRequire = createRequire(join(root, "package.json"));
  const playwright = join(rootRequire.resolve("@playwright/test/package.json"), "..", "cli.js");
  console.log("[integration] Running Playwright against isolated real services");
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [playwright, "test"], {
      cwd: root,
      env,
      stdio: "inherit",
      signal: abort.signal,
      timeout: 180000
    });
    child.once("error", reject);
    child.once("exit", code =>
      code === 0 ? resolve() : reject(new Error(`Playwright failed (${code})`))
    );
  });
}

async function stopService(child: ChildProcess) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  await new Promise<void>(resolve => {
    const timer = setTimeout(() => child.kill("SIGKILL"), 10000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

try {
  await docker(["info", "--format", "{{.ServerVersion}}"], abort.signal);
  for (const [container, image, internal, args] of [
    [
      mysqlContainer,
      "mysql:8.0",
      "3306",
      [
        "--tmpfs",
        "/var/lib/mysql",
        "-e",
        "MYSQL_ALLOW_EMPTY_PASSWORD=yes",
        "-e",
        "MYSQL_ROOT_HOST=%"
      ]
    ],
    [redisContainer, "redis:8.12.2-alpine3.23", "6379", ["--tmpfs", "/data"]]
  ] as const) {
    const hostPort = await freePort();
    await docker(
      [
        "create",
        "--name",
        container,
        "--label",
        `opencode.scope=${scope}`,
        "-p",
        `127.0.0.1:${hostPort}:${internal}`,
        ...args,
        image,
        ...(internal === "6379"
          ? [
              "redis-server",
              "--dir",
              "/tmp",
              "--appendonly",
              "yes",
              "--notify-keyspace-events",
              "Ex"
            ]
          : [])
      ],
      abort.signal
    );
    owned.push(container);
    await docker(["start", container], abort.signal);
  }
  await ready(mysqlContainer, [
    "mysql",
    "--protocol=TCP",
    "-h127.0.0.1",
    "-uroot",
    "-e",
    "SELECT 1"
  ]);
  await ready(redisContainer, ["redis-cli", "PING"]);
  const mysqlPort = await port(mysqlContainer, "3306/tcp");
  const redisUrl = `redis://127.0.0.1:${await port(redisContainer, "6379/tcp")}`;
  // Inherit OS execution paths only, never application config, dotenv or Node preloads.
  const env: NodeJS.ProcessEnv = {};
  for (const key of [
    "PATH",
    "Path",
    "SystemRoot",
    "SYSTEMROOT",
    "WINDIR",
    "TEMP",
    "TMP",
    "HOME",
    "USERPROFILE"
  ]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  Object.assign(env, {
    NODE_ENV: "test",
    PORT: "8080",
    DB_HOST: "127.0.0.1",
    DB_PORT: mysqlPort,
    DB_USER: "root",
    DB_PASSWORD: "",
    REDIS_URL: redisUrl,
    BETTER_AUTH_URL: "http://127.0.0.1:8080",
    BETTER_AUTH_SECRET: randomUUID() + randomUUID(),
    TRUST_PROXY: "false",
    ENABLE_REDIS_EXPIRATION_LISTENER: "false",
    ACCESS_TOKEN_TTL_SECONDS: "86400",
    REFRESH_TOKEN_TTL_SECONDS: "604800",
    CORS_ORIGINS: "http://127.0.0.1:8848",
    SEED_ADMIN_USERNAME: "admin",
    SEED_ADMIN_EMAIL: "integration@example.invalid",
    SEED_ADMIN_PASSWORD: "first-custom-123",
    INTEGRATION_RESOURCE_SCOPE: scope,
    INTEGRATION_MYSQL_CONTAINER: mysqlContainer,
    INTEGRATION_REDIS_CONTAINER: redisContainer,
    INTEGRATION_MYSQL_PORT: mysqlPort,
    INTEGRATION_REDIS_URL: redisUrl
  });
  const failures: string[] = [];
  for (const mode of e2e ? ["migration"] : ["baseline", "migration"]) {
    env.DB_NAME = `it_${scope.slice(12)}_${mode}`;
    await docker(
      [
        "exec",
        mysqlContainer,
        "mysql",
        "-uroot",
        "-e",
        `CREATE DATABASE \`${env.DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
      ],
      abort.signal
    );
    try {
      if (mode === "baseline") {
        await run("user-transaction.integration.ts", env, true);
        await run("initialization-check.ts", env);
        await run("redis-session.integration.ts", env, true);
        await run("redis-unavailable.integration.ts", env, true);
      } else await run("migration-check.ts", env);
      if (e2e) {
        await new Promise<void>((resolve, reject) => {
          const child = spawn(process.execPath, ["--import", "tsx", "src/db/seed-admin.ts"], {
            cwd: join(root, "apps", "server"),
            env,
            stdio: "inherit",
            signal: abort.signal,
            timeout: 30000
          });
          child.once("error", reject);
          child.once("exit", code =>
            code === 0 ? resolve() : reject(new Error(`Seed failed (${code})`))
          );
        });
        await browserAcceptance(env);
      } else {
        if (mode === "migration") await run("initialization-check.ts", env);
        await run("business-api.integration.ts", env, true);
      }
    } catch (error) {
      failures.push(mode);
      console.error(`[integration] ${error instanceof Error ? error.message : "Test failed"}`);
      if (abort.signal.aborted) throw error;
    }
  }
  if (failures.length) throw new Error(`Integration acceptance failed: ${failures.join(", ")}`);
  console.log("[integration] All isolated acceptance checks passed");
} catch (error) {
  console.error(`[integration] ${error instanceof Error ? error.message : "Failed"}`);
  process.exitCode = 1;
} finally {
  for (const child of services.toReversed()) await stopService(child);
  for (const container of owned.toReversed()) {
    try {
      const label = await docker([
        "inspect",
        "--format",
        '{{index .Config.Labels "opencode.scope"}}',
        container
      ]);
      if (label === scope) {
        await docker(["rm", "-f", "-v", container]);
        console.log(`[integration] Removed ${container}`);
      } else {
        console.error(`[integration] Container ownership changed; refusing cleanup: ${container}`);
        process.exitCode = 1;
      }
    } catch {
      console.error(`[integration] Cleanup failed for owned container ${container}`);
      process.exitCode = 1;
    }
  }
  process.removeListener("SIGINT", interrupt);
  process.removeListener("SIGTERM", interrupt);
}
