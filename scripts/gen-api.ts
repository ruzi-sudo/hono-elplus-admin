import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT_DIR = fileURLToPath(new URL("../", import.meta.url));
const TARGET_MAP = {
  server: {
    url: process.env.SERVER_OPENAPI_URL ?? "http://127.0.0.1:8080/api/docs/openapi.json",
    json: path.join(ROOT_DIR, "packages", "api", "server.openapi.json"),
    dts: path.join(ROOT_DIR, "packages", "api", "src", "server.d.ts")
  },
  openapi: {
    url: process.env.OPENAPI_SPEC_URL ?? "http://127.0.0.1:8081/docs/openapi.json",
    json: path.join(ROOT_DIR, "packages", "api", "openapi.json"),
    dts: path.join(ROOT_DIR, "packages", "api", "src", "openapi.d.ts")
  }
} as const;

type TargetName = keyof typeof TARGET_MAP;

async function fetchSpecText(target: TargetName, offline: boolean): Promise<string> {
  if (offline) {
    const docsPath = target === "server" ? "/api/docs/openapi.json" : "/docs/openapi.json";
    const code = `
      ${
        target === "openapi"
          ? 'import { createOpenApiApp } from "./apps/openapi/src/app.ts"; const app = createOpenApiApp(() => []);'
          : 'import { app } from "./apps/server/src/routes/app.route.ts";'
      }
      console.log = () => {};
      const res = await app.request("${docsPath}");
      process.stdout.write(await res.text());
    `;
    const serverRequire = createRequire(path.join(ROOT_DIR, "apps/server/package.json"));
    const loader = serverRequire.resolve("tsx");
    const out = spawnSync(process.execPath, ["--import", pathToFileURL(loader).href, "-e", code], {
      cwd: ROOT_DIR,
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "test",
        BETTER_AUTH_SECRET: "contract-generation-only-not-a-runtime-secret-123456",
        DB_HOST: "127.0.0.1",
        DB_PORT: "1",
        DB_NAME: "contract_export",
        DB_USER: "unused",
        DB_PASSWORD: "unused",
        REDIS_URL: "redis://127.0.0.1:1",
        PORT: "8080",
        OPENAPI_PORT: "8081",
        BETTER_AUTH_URL: "http://127.0.0.1:8080",
        OPENAPI_API_KEYS: "",
        TRUST_PROXY: "false",
        CORS_ORIGINS: "http://127.0.0.1:8848",
        ACCESS_TOKEN_TTL_SECONDS: "3600",
        REFRESH_TOKEN_TTL_SECONDS: "7200",
        ENABLE_REDIS_EXPIRATION_LISTENER: "false"
      },
      timeout: 30_000
    });
    if (out.status !== 0 || out.error)
      throw new Error(
        "Offline OpenAPI export failed (check route policies and schema configuration)"
      );
    const spec = JSON.parse(out.stdout);
    if (!spec.openapi || !spec.paths) throw new Error("Invalid OpenAPI export");
    return JSON.stringify(spec, null, 2);
  }

  const cfg = TARGET_MAP[target];
  console.log(`[api:gen] Fetching ${target} spec from ${cfg.url} ...`);
  const res = await fetch(cfg.url);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  return res.text();
}

async function generate(target: TargetName, offline: boolean, check: boolean): Promise<void> {
  const cfg = TARGET_MAP[target];
  const specText = await fetchSpecText(target, offline);
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "admin-api-contract-"));
  try {
    const json = path.join(temporary, path.basename(cfg.json));
    const dts = path.join(temporary, path.basename(cfg.dts));
    fs.writeFileSync(json, specText, "utf8");
    const generator = path.join(ROOT_DIR, "node_modules", "openapi-typescript", "bin", "cli.js");
    const gen = spawnSync(process.execPath, [generator, json, "-o", dts], {
      cwd: ROOT_DIR,
      stdio: "inherit"
    });
    if (gen.status !== 0 || gen.error) throw new Error("OpenAPI type generation failed");
    const formatter = path.join(ROOT_DIR, "node_modules", "oxfmt", "bin", "oxfmt");
    const format = spawnSync(
      process.execPath,
      [formatter, "--config", path.join(ROOT_DIR, ".oxfmtrc.json"), "--write", json, dts],
      {
        cwd: ROOT_DIR,
        stdio: "pipe"
      }
    );
    if (format.status !== 0 || format.error) throw new Error("OpenAPI formatting failed");
    const drift: string[] = [];
    for (const [generated, destination] of [
      [json, cfg.json],
      [dts, cfg.dts]
    ]) {
      const content = fs.readFileSync(generated);
      if (check) {
        if (!fs.existsSync(destination) || !content.equals(fs.readFileSync(destination))) {
          drift.push(path.relative(ROOT_DIR, destination));
        }
      } else {
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.writeFileSync(destination, content);
      }
    }
    if (drift.length)
      throw new Error(
        `Generated API contract drift: ${drift.join(", ")}. Run pnpm api:gen ${target} --offline`
      );
    console.log(`[api:gen] ${check ? "Checked" : "Generated"} ${path.relative(ROOT_DIR, cfg.dts)}`);
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}

const args = process.argv.slice(2);
const offline = args.includes("--offline");
const targetArg = (args.find(a => !a.startsWith("-")) ?? "server") as TargetName;

if (!(targetArg in TARGET_MAP)) {
  console.error("[api:gen] 用法: pnpm api:gen [server|openapi] [--offline] [--check]");
  process.exit(1);
}

await generate(targetArg, offline, args.includes("--check"));
