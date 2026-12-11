import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { resolveMenuComponent } from "../../src/router/component-resolver.ts";

test("component resolver uses exact controlled keys and rejects ambiguous or unsafe paths", () => {
  const modules = {
    "/src/views/system/user/index.vue": "user",
    "/src/views/other/system/user/index.vue": "other",
    "/src/views/welcome/index.vue": "home"
  };
  for (const component of [
    "views/system/user/index.vue",
    "/src/views/system/user/index.vue",
    "system/user/index.vue"
  ]) {
    assert.equal(resolveMenuComponent(modules, component, "/unrelated"), "user");
  }
  assert.equal(resolveMenuComponent(modules, undefined, "/welcome"), "home");
  assert.throws(() => resolveMenuComponent(modules, undefined, "/user"), /not found/);
  assert.throws(() => resolveMenuComponent(modules, "../system/user/index.vue", "/"), /Invalid/);
  assert.throws(
    () =>
      resolveMenuComponent(
        { ...modules, "/src/views/welcome.vue": "ambiguous" },
        undefined,
        "/welcome"
      ),
    /ambiguous/
  );
});

test("all baseline database menu component paths resolve to existing view files", () => {
  const sql = readFileSync(new URL("../../../../docker/mysql/init.sql", import.meta.url), "utf8");
  const components = [...sql.matchAll(/'(views\/[^']+\.(?:vue|tsx))'/g)].map(match => match[1]);
  assert.ok(components.length > 0);
  for (const component of components) {
    const file = new URL(`../../src/${component}`, import.meta.url);
    assert.ok(readFileSync(file).length > 0);
    assert.equal(
      resolveMenuComponent({ [`/src/${component}`]: component }, component, "/"),
      component
    );
  }
});
