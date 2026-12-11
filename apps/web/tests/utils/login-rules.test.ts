import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as validation from "../../../../packages/shared/src/validation/index.ts";
import { zodFormRule } from "../../src/utils/zod-form.ts";

function error(rules, value) {
  let result;
  rules.password[0].validator({}, value, issue => {
    result = issue;
  });
  return result;
}

test("login accepts existing long passwords while registration enforces the write policy", () => {
  const modules = {
    vue: { reactive: value => value },
    "@hono-elplus-admin/shared/validation": validation,
    "@/plugins/i18n": { transformI18n: key => key },
    "@/utils/zod-form": { zodFormRule }
  };
  const source = readFileSync(
    new URL("../../src/views/login/utils/rule.ts", import.meta.url),
    "utf8"
  );
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS }
  }).outputText;
  const exports = {} as any;
  runInNewContext(output, { exports, require: name => modules[name] });
  assert.equal(error(exports.loginRules, "a".repeat(128)), undefined);
  assert.equal(error(exports.loginRules, "密".repeat(25)), undefined);
  assert.ok(error(exports.loginRules, ""));
  assert.equal(error(exports.registerRules, "a".repeat(72)), undefined);
  assert.ok(error(exports.registerRules, "a".repeat(73)));
  assert.ok(error(exports.registerRules, "密".repeat(25)));
});
