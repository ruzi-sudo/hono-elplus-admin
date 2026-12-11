import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function harness(failure?: unknown) {
  let guard;
  let options;
  let clearCount = 0;
  let initCount = 0;
  let initialized = false;
  const modules = {
    "js-cookie": { get: () => "present" },
    "@/config": { getConfig: () => ({}) },
    "@/utils/progress": { start() {}, done() {} },
    "@/plugins/i18n": { transformI18n: value => value },
    "@/utils/tree": { buildHierarchyTree: value => value },
    "./modules/remaining": [],
    "@/store/modules/multiTags": { useMultiTagsStoreHook: () => ({ getMultiTagsCache: true }) },
    "@/store/modules/permission": { usePermissionStoreHook: () => ({}) },
    "@pureadmin/utils": {
      isUrl: () => false,
      cloneDeep: value => value,
      isAllEmpty: value => !value
    },
    "@/utils/auth": {
      getStoredUser: () => ({ username: "user" }),
      removeToken: () => clearCount++
    },
    "./utils": {
      ascending: value => value,
      formatTwoStageRoutes: () => [{ path: "/", children: [] }],
      formatFlatteningRoutes: value => value,
      getHistoryMode: () => ({}),
      isRoutesInitialized: () => initialized,
      initRouter: async () => {
        initCount++;
        if (failure) throw failure;
        initialized = true;
      },
      isOneOfArray: () => true
    },
    "vue-router": {
      createRouter: config => {
        options = config;
        return { beforeEach: handler => (guard = handler), afterEach() {} };
      }
    }
  };
  const source = readFileSync(new URL("../../src/router/index.ts", import.meta.url), "utf8")
    .replace(/import\.meta\.glob\([\s\S]*?\n\);/, "{};")
    .replaceAll("import.meta.env", "({})");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS }
  }).outputText;
  runInNewContext(output, {
    exports: {},
    require: name => modules[name],
    document: { documentElement: { scrollTop: 35 }, body: { scrollTop: 0 } }
  });
  return {
    navigate: path => guard({ path, fullPath: path, name: "target", meta: {}, matched: [] }, {}),
    clearCount: () => clearCount,
    initCount: () => initCount,
    recover: () => {
      failure = undefined;
    },
    scroll: (saved?, saveSrollTop = false) =>
      options.scrollBehavior({}, { meta: { saveSrollTop } }, saved)
  };
}

for (const failure of [{ code: 503 }, { response: { status: 403 } }, new Error("Network Error")]) {
  test(`menu failure preserves session and only retries on user navigation: ${String(failure)}`, async () => {
    const app = harness(failure);
    const result = await app.navigate("/system/user/index");
    assert.equal(result.path, "/error/menu-load");
    assert.equal(result.query.redirect, "/system/user/index");
    assert.equal(await app.navigate(result.path), true);
    assert.equal(app.initCount(), 1);
    assert.equal(app.clearCount(), 0);
    app.recover();
    assert.equal(await app.navigate("/system/user/index"), true);
    assert.equal(app.initCount(), 2);
  });
}

test("explicit menu 401 clears identity", async () => {
  const app = harness({ response: { status: 401 } });
  assert.equal((await app.navigate("/welcome")).path, "/login");
  assert.equal(app.clearCount(), 1);
});

test("scroll returns synchronously for saved, preserved and default positions", () => {
  const app = harness();
  const saved = { left: 4, top: 90 };
  assert.equal(app.scroll(saved), saved);
  assert.equal(app.scroll(undefined, true).top, 35);
  assert.equal(app.scroll().top, 0);
});
