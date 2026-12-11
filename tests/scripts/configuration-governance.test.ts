import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { test } from "node:test";
import * as shared from "../../packages/shared/src/index.ts";
import * as api from "../../packages/shared/src/api/index.ts";
import * as logging from "../../packages/shared/src/logging/index.ts";
import * as errors from "../../packages/shared/src/errors/index.ts";

const root = new URL("../../", import.meta.url);
const readJson = (relative: string) => JSON.parse(readFileSync(new URL(relative, root), "utf8"));

test("workspace consumers declare and inherit the TypeScript configuration package", () => {
  const name = "@hono-elplus-admin/typescript-config";
  assert.equal(readJson("packages/typescript-config/package.json").name, name);
  assert.ok(!existsSync(new URL("packages/config/tsconfig/package.json", root)));
  for (const category of ["apps", "packages"]) {
    for (const entry of readdirSync(new URL(`${category}/`, root), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const directory = `${category}/${entry.name}`;
      if (!existsSync(new URL(`${directory}/tsconfig.json`, root))) continue;
      const config = readJson(`${directory}/tsconfig.json`);
      assert.ok(config.extends.startsWith(`${name}/`), directory);
      assert.equal(readJson(`${directory}/package.json`).devDependencies[name], "workspace:*");
      const preset = config.extends.slice(name.length + 1);
      assert.ok(existsSync(new URL(`packages/typescript-config/${preset}`, root)), preset);
    }
  }
  assert.ok(
    readJson("turbo.json").globalDependencies.includes("packages/typescript-config/*.json")
  );
});

test("shared root remains an export entry and preserves existing public symbols", () => {
  const files = readdirSync(new URL("packages/shared/src/", root), { withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => entry.name);
  assert.deepEqual(files, ["index.ts"]);
  for (const module of [api, logging, errors]) {
    for (const [key, value] of Object.entries(module)) assert.equal(shared[key], value, key);
  }
  assert.equal(api.apiEnvelope(0, "request-1", "en").msg, "Success");
  assert.equal("logEvent" in api, false);
  assert.equal("apiEnvelope" in logging, false);
});

test("TypeScript presets separate Node consumers from browser globals", () => {
  const base = readJson("packages/typescript-config/base.json");
  const node = readJson("packages/typescript-config/node.json");
  const vue = readJson("packages/typescript-config/vue.json");
  assert.deepEqual(base.compilerOptions.lib, ["ESNext"]);
  assert.equal(node.extends, "./base.json");
  assert.deepEqual(node.compilerOptions.lib, ["ESNext"]);
  assert.deepEqual(node.compilerOptions.types, ["node"]);
  assert.ok(vue.compilerOptions.lib.includes("DOM"));
  assert.ok(readJson("packages/shared/tsconfig.json").compilerOptions.lib.includes("DOM"));
  for (const directory of ["apps/server", "apps/openapi", "packages/db"]) {
    const config = readJson(`${directory}/tsconfig.json`);
    assert.equal(config.extends, "@hono-elplus-admin/typescript-config/node.json");
    assert.equal(config.compilerOptions.types, undefined);
  }
  assert.ok(readJson("packages/typescript-config/package.json").files.includes("node.json"));
  assert.ok(!existsSync(new URL("packages/config/", root)));
});
