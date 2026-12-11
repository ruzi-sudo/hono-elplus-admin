import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const root = process.cwd();

test("setup force and reset preserve selected credentials and local data", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "admin-setup-test-"));
  try {
    cpSync(path.join(root, "scripts"), path.join(dir, "scripts"), { recursive: true });
    for (const directory of ["apps/server", "apps/openapi", "apps/web", "docker"]) {
      mkdirSync(path.join(dir, directory), { recursive: true });
      cpSync(path.join(root, directory, ".env.example"), path.join(dir, directory, ".env.example"));
    }
    mkdirSync(path.join(dir, ".local"));
    const file = path.join(dir, "apps/server/.env");
    const original = "NODE_ENV=development\nDB_PASSWORD=existing-test-secret\nDB_USER=root\n";
    writeFileSync(file, original);
    writeFileSync(path.join(dir, ".local/data-marker"), "preserve");
    const env = { PATH: process.env.PATH };
    const run = (...args: string[]) =>
      spawnSync(process.execPath, ["--experimental-strip-types", "scripts/setup.ts", ...args], {
        cwd: dir,
        encoding: "utf8",
        env
      });
    const init = run("--force", "--skip-docker", "--skip-seed");
    assert.equal(init.status, 0, init.stderr);
    const state = JSON.parse(readFileSync(path.join(dir, ".local/setup-state.json"), "utf8"));
    assert.deepEqual(state.steps, {
      docker: "skipped",
      services: "not-verified",
      administrator: "skipped"
    });
    assert.doesNotMatch(JSON.stringify(state), /password|secret|existing-test-secret/i);
    assert.match(init.stdout, /尚未验收/);
    assert.equal(readFileSync(file, "utf8"), original);
    assert.equal(run("reset").status, 0);
    assert.equal(readFileSync(file, "utf8"), original);
    assert.ok(existsSync(path.join(dir, ".local/data-marker")));
    assert.ok(!existsSync(path.join(dir, ".local/setup-state.json")));
    const production = spawnSync(
      process.execPath,
      ["--experimental-strip-types", "scripts/setup.ts", "--skip-docker"],
      {
        cwd: dir,
        encoding: "utf8",
        env: { ...env, NODE_ENV: "production" }
      }
    );
    assert.notEqual(production.status, 0);
    assert.match(production.stderr, /生产环境必须显式提供非默认密码/);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("setup check validates each responsibility directory .env and accepts process overrides", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "admin-setup-check-"));
  try {
    cpSync(path.join(root, "scripts"), path.join(dir, "scripts"), { recursive: true });
    for (const directory of ["apps/server", "apps/openapi", "apps/web", "docker"]) {
      mkdirSync(path.join(dir, directory), { recursive: true });
      writeFileSync(path.join(dir, directory, ".env.example"), "DB_HOST=localhost\nDB_PASSWORD=\n");
      writeFileSync(path.join(dir, directory, ".env"), "DB_HOST=local\n");
      writeFileSync(path.join(dir, directory, ".env.local"), "DB_PASSWORD=excluded\n");
    }
    const run = (overrides: NodeJS.ProcessEnv = {}) =>
      spawnSync(process.execPath, ["--experimental-strip-types", "scripts/setup.ts", "check"], {
        cwd: dir,
        encoding: "utf8",
        env: { PATH: process.env.PATH, ...overrides }
      });
    const incomplete = run();
    assert.notEqual(incomplete.status, 0);
    assert.match(incomplete.stderr, /DB_PASSWORD/);
    const complete = run({ DB_PASSWORD: "" });
    assert.equal(complete.status, 0, complete.stderr);
    assert.match(complete.stdout, /apps[\\/]server[\\/]\.env/);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("setup creates independent app files and coordinates local infrastructure without storing secrets in state", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "admin-app-setup-"));
  try {
    cpSync(path.join(root, "scripts"), path.join(dir, "scripts"), { recursive: true });
    for (const directory of ["apps/server", "apps/openapi", "apps/web", "docker"]) {
      mkdirSync(path.join(dir, directory), { recursive: true });
      cpSync(path.join(root, directory, ".env.example"), path.join(dir, directory, ".env.example"));
    }
    const result = spawnSync(
      process.execPath,
      ["--experimental-strip-types", "scripts/setup.ts", "--skip-docker", "--skip-seed"],
      {
        cwd: dir,
        encoding: "utf8",
        env: { PATH: process.env.PATH }
      }
    );
    assert.equal(result.status, 0, result.stderr);
    const server = readFileSync(path.join(dir, "apps/server/.env"), "utf8");
    const docker = readFileSync(path.join(dir, "docker/.env"), "utf8");
    const serverPassword = /^DB_PASSWORD=(.+)$/m.exec(server)![1];
    assert.ok(serverPassword.length >= 32);
    assert.equal(/^DB_PASSWORD=(.+)$/m.exec(docker)![1], serverPassword);
    const web = readFileSync(path.join(dir, "apps/web/.env"), "utf8");
    const openapi = readFileSync(path.join(dir, "apps/openapi/.env"), "utf8");
    assert.doesNotMatch(web, /DB_PASSWORD|BETTER_AUTH_SECRET/);
    assert.doesNotMatch(openapi, /DB_PASSWORD|BETTER_AUTH_SECRET/);
    const state = readFileSync(path.join(dir, ".local/setup-state.json"), "utf8");
    assert.ok(!state.includes(serverPassword));
    assert.equal(existsSync(path.join(dir, ".local/.env.dev")), false);
    const production = spawnSync(
      process.execPath,
      ["--experimental-strip-types", "scripts/setup.ts", "--skip-docker", "--skip-seed"],
      {
        cwd: dir,
        encoding: "utf8",
        env: { PATH: process.env.PATH, NODE_ENV: "production" }
      }
    );
    assert.equal(production.status, 0, production.stderr);
    assert.equal(existsSync(path.join(dir, "apps/server/.env.production")), false);
    assert.equal(readFileSync(path.join(dir, "apps/server/.env"), "utf8"), server);
    assert.equal(readFileSync(path.join(dir, "docker/.env"), "utf8"), docker);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("setup doctor launches native and JavaScript package manager entrypoints correctly", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "admin-doctor-test-"));
  try {
    cpSync(path.join(root, "scripts"), path.join(dir, "scripts"), { recursive: true });
    writeFileSync(path.join(dir, "scripts/check-services.ts"), "process.exit(0);\n");
    const cli = path.join(dir, "package-manager.cjs");
    writeFileSync(cli, 'console.log("fixture-version");\n');
    for (const [entry, version] of [
      [process.execPath, process.version],
      [cli, "fixture-version"]
    ]) {
      const result = spawnSync(
        process.execPath,
        ["--experimental-strip-types", "scripts/setup.ts", "doctor"],
        {
          cwd: dir,
          encoding: "utf8",
          env: { PATH: process.env.PATH, NODE_ENV: "test", npm_execpath: entry }
        }
      );
      assert.equal(result.status, 0, result.stderr);
      assert.ok(result.stdout.includes(`[OK] pnpm: ${version}`), result.stdout);
      assert.match(result.stdout, /Env File: process environment/);
      assert.match(result.stdout, /要求 >= 22\.0\.0/);
    }
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("SQL baseline contains no users, credentials, bindings or fabricated logs", () => {
  const sql = readFileSync(path.join(root, "docker/mysql/init.sql"), "utf8");
  assert.doesNotMatch(sql, /INSERT\s+(?:IGNORE\s+)?INTO\s+sys_(?:users|user_roles|login_logs)\b/i);
  assert.doesNotMatch(sql, /admin123|\$2[aby]\$|^USE\s/im);
  assert.match(sql, /role_row\.code = 'admin'/);
});
