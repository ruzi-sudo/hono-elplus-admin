import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

test("contract check accepts current uncommitted output and rejects drift without overwriting", async () => {
  const root = process.cwd();
  const directory = mkdtempSync(path.join(tmpdir(), "admin-contract-test-"));
  const server = createServer((_request, response) => {
    response.setHeader("content-type", "application/json");
    response.end(
      JSON.stringify({ openapi: "3.1.0", info: { title: "Fixture", version: "1" }, paths: {} })
    );
  });
  try {
    mkdirSync(path.join(directory, "scripts"));
    copyFileSync(path.join(root, "scripts/gen-api.ts"), path.join(directory, "scripts/gen-api.ts"));
    copyFileSync(path.join(root, ".oxfmtrc.json"), path.join(directory, ".oxfmtrc.json"));
    symlinkSync(path.join(root, "node_modules"), path.join(directory, "node_modules"), "junction");
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const run = (check = false) =>
      new Promise<{ code: number | null; output: string }>((resolve, reject) => {
        const child = spawn(
          process.execPath,
          [
            "--experimental-strip-types",
            "scripts/gen-api.ts",
            "server",
            ...(check ? ["--check"] : [])
          ],
          {
            cwd: directory,
            env: { ...process.env, SERVER_OPENAPI_URL: `http://127.0.0.1:${address.port}/spec` },
            stdio: ["ignore", "pipe", "pipe"]
          }
        );
        let output = "";
        child.stdout.on("data", data => {
          output += data;
        });
        child.stderr.on("data", data => {
          output += data;
        });
        child.once("error", reject);
        child.once("exit", code => resolve({ code, output }));
      });
    const generated = await run();
    assert.equal(generated.code, 0, generated.output);
    const checked = await run(true);
    assert.equal(checked.code, 0, checked.output);
    const declaration = path.join(directory, "packages/api/src/server.d.ts");
    const changed = readFileSync(declaration, "utf8") + "// stale declaration\n";
    writeFileSync(declaration, changed);
    const drift = await run(true);
    assert.notEqual(drift.code, 0);
    assert.match(drift.output, /Generated API contract drift/);
    assert.equal(readFileSync(declaration, "utf8"), changed);
    rmSync(path.join(directory, "packages/api/server.openapi.json"));
    assert.notEqual((await run(true)).code, 0);
  } finally {
    server.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
