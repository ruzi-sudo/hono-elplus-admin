import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readWorkspaceEnv } from "../../scripts/load-env.mjs";

const loaderUrl = new URL("../../scripts/load-env.mjs", import.meta.url).href;

function fixture(files: Record<string, string>, run: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), "application-env-"));
  try {
    for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("only application .env loads and process values including empty strings win", () => {
  fixture(
    {
      ".env": "BASE=base\nPROCESS=file\nEMPTY=file\n",
      ".env.local": "LOCAL=excluded",
      ".env.production": "BASE=excluded",
      ".env.production.local": "LOCAL=excluded"
    },
    dir => {
      const source = { NODE_ENV: "production", PROCESS: "process", EMPTY: "", BASE: undefined };
      assert.deepEqual(readWorkspaceEnv(dir, source), {
        values: { BASE: "base", NODE_ENV: "production", PROCESS: "process", EMPTY: "" },
        files: [join(dir, ".env")]
      });
      assert.equal(source.BASE, undefined);
    }
  );
});

test("test mode skips all local files and uses injected values", () => {
  fixture({ ".env": "SECRET=excluded", ".env.test": "SECRET=excluded" }, dir => {
    assert.deepEqual(readWorkspaceEnv(dir, { NODE_ENV: "test", VALUE: "injected" }), {
      values: { NODE_ENV: "test", VALUE: "injected" },
      files: []
    });
    const result = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
      import {loadWorkspaceEnv} from ${JSON.stringify(loaderUrl)};
      console.log(JSON.stringify([loadWorkspaceEnv(${JSON.stringify(dir)}), process.env.SECRET]));
    `
      ],
      { encoding: "utf8", env: { NODE_ENV: "test" } }
    );
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), [null, null]);
  });
});

test("fixed application directories ignore parents and isolate siblings without mutating process", () => {
  fixture({ ".env": "PARENT=excluded" }, dir => {
    const server = join(dir, "server");
    const openapi = join(dir, "openapi");
    mkdirSync(server);
    mkdirSync(openapi);
    writeFileSync(join(server, ".env"), "SERVICE=server");
    writeFileSync(join(openapi, ".env"), "SERVICE=openapi");
    const before = { ...process.env };
    assert.deepEqual(readWorkspaceEnv(server, {}).values, { SERVICE: "server" });
    assert.deepEqual(readWorkspaceEnv(openapi, {}).values, { SERVICE: "openapi" });
    assert.deepEqual({ ...process.env }, before);
  });
});

test("production can run entirely from process variables without files", () => {
  fixture({}, dir => {
    assert.deepEqual(readWorkspaceEnv(dir, { NODE_ENV: "production", PORT: "8080" }), {
      values: { NODE_ENV: "production", PORT: "8080" },
      files: []
    });
  });
});

test("native --env-file supplies non-default files and preserves process overrides", () => {
  fixture(
    { ".env": "VALUE=local\nLOCAL=loaded", "selected.env": "VALUE=selected\nOVERRIDE=file" },
    dir => {
      const result = spawnSync(
        process.execPath,
        [
          "--env-file=selected.env",
          "--input-type=module",
          "-e",
          `
      import {loadWorkspaceEnv} from ${JSON.stringify(loaderUrl)};
      const file=loadWorkspaceEnv(${JSON.stringify(dir)});
      console.log(JSON.stringify({file,value:process.env.VALUE,override:process.env.OVERRIDE,local:process.env.LOCAL}));`
        ],
        { cwd: dir, encoding: "utf8", env: { OVERRIDE: "process" } }
      );
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), {
        file: join(dir, ".env"),
        value: "selected",
        override: "process",
        local: "loaded"
      });
      const missing = spawnSync(process.execPath, ["--env-file=missing.env", "-e", ""], {
        cwd: dir,
        encoding: "utf8",
        env: {}
      });
      assert.notEqual(missing.status, 0);
    }
  );
});

test("native dotenv parsing supports export, comments, quotes and literal variables", () => {
  fixture(
    { ".env": 'export PLAIN=value # comment\nQUOTED="two words"\nLITERAL=${PLAIN}\nEMPTY=\n' },
    dir => {
      assert.deepEqual(readWorkspaceEnv(dir, {}).values, {
        PLAIN: "value",
        QUOTED: "two words",
        LITERAL: "${PLAIN}",
        EMPTY: ""
      });
    }
  );
});
