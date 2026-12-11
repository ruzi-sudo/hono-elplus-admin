import { spawnSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";

const ACTION_MAP: Record<string, string> = {
  init: "db:init",
  check: "db:check",
  generate: "db:generate",
  migrate: "db:migrate",
  push: "db:push",
  introspect: "db:introspect",
  studio: "db:studio",
  seed: "db:seed:admin"
};

const action = process.argv[2];
if (!action || !(action in ACTION_MAP)) {
  console.error(`[db] 用法: pnpm db <${Object.keys(ACTION_MAP).join("|")}>`);
  process.exit(1);
}

const pnpmCli = process.env.npm_execpath;
const pnpmScript = !!pnpmCli && /\.[cm]?js$/i.test(pnpmCli);
const result = spawnSync(
  pnpmScript ? process.execPath : (pnpmCli ?? "pnpm"),
  [
    ...(pnpmScript ? [pnpmCli!] : []),
    "--filter",
    "@hono-elplus-admin/server",
    "run",
    ACTION_MAP[action]
  ],
  {
    cwd: fileURLToPath(new URL("../", import.meta.url)),
    stdio: "inherit",
    shell: !pnpmCli && process.platform === "win32"
  }
);
process.exit(result.status ?? 1);
