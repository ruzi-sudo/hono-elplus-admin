import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as contract from "../../../../packages/shared/src/api/index.ts";

const require = createRequire(import.meta.url);

function createHarness(locale = "zh") {
  let requestInterceptor;
  let responseSuccess;
  let responseFailure;
  let clearCount = 0;
  let refreshCount = 0;
  let resolveRefresh;
  let rejectRefresh;
  const refresh = new Promise((resolve, reject) => {
    resolveRefresh = resolve;
    rejectRefresh = reject;
  });
  const instance = {
    interceptors: {
      request: { use: handler => (requestInterceptor = handler) },
      response: {
        use: (success, failure) => {
          responseSuccess = success;
          responseFailure = failure;
        }
      }
    }
  };
  const modules = {
    "@hono-elplus-admin/shared/api": contract,
    "@/config": { responsiveStorageNameSpace: () => "test-" },
    "@pureadmin/utils": { storageLocal: () => ({ getItem: () => ({ locale }) }) },
    axios: { create: () => instance, isCancel: error => error.code === "ERR_CANCELED" },
    qs: { stringify: () => "" },
    "@/utils/message": { message: () => {} },
    "@/plugins/i18n": { $t: value => value, transformI18n: value => value },
    "@/utils/auth": {
      getToken: () => ({ refreshToken: "refresh", expires: "expired" }),
      parseExpiration: () => 0,
      formatToken: token => `Bearer ${token}`
    },
    "@/store/modules/user": {
      useUserStoreHook: () => ({
        handRefreshToken: () => {
          refreshCount++;
          return refresh;
        },
        clearLoginState: () => clearCount++
      })
    }
  };
  const source = readFileSync(new URL("../../src/utils/http/index.ts", import.meta.url), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  runInNewContext(output, {
    exports: {},
    require: name => modules[name] ?? require(name),
    window: { setTimeout: () => 0 }
  });
  return {
    request: () => requestInterceptor({ url: "/api/protected", headers: {} }),
    success: data => responseSuccess({ data, config: {} }),
    failure: error => responseFailure(error),
    resolveRefresh: value => resolveRefresh(value),
    rejectRefresh: error => rejectRefresh(error),
    clearCount: () => clearCount,
    refreshCount: () => refreshCount
  };
}

for (const reason of [{ code: 503 }, new Error("Network Error")]) {
  test(`refresh failure preserves identity and settles all waiters: ${String(reason)}`, async () => {
    const harness = createHarness();
    const pending = Promise.allSettled([harness.request(), harness.request(), harness.request()]);
    await Promise.resolve();
    harness.rejectRefresh(reason);
    const results = await pending;
    assert.ok(results.every(result => result.status === "rejected" && result.reason === reason));
    assert.equal(harness.clearCount(), 0);
    assert.equal(harness.refreshCount(), 1);
    await Promise.resolve();
    await assert.rejects(harness.request());
    assert.equal(harness.refreshCount(), 2);
  });
}

test("successful refresh releases all queued requests with the new token", async () => {
  const harness = createHarness();
  const pending = Promise.all([harness.request(), harness.request()]);
  harness.resolveRefresh({ data: { accessToken: "new-token" } });
  const configs = await pending;
  assert.ok(configs.every(config => config.headers.Authorization === "Bearer new-token"));
  assert.equal(harness.clearCount(), 0);
  assert.equal(harness.refreshCount(), 1);
});

test("a request started by a released waiter can start another refresh without hanging", async () => {
  const harness = createHarness();
  const first = harness.request().then(() => harness.request());
  harness.resolveRefresh({ data: { accessToken: "new-token" } });
  const config = await first;
  assert.equal(config.headers.Authorization, "Bearer new-token");
  assert.equal(harness.refreshCount(), 2);
});

test("only explicit 401 responses clear identity", async () => {
  for (const [status, code, expected] of [
    [503, 503, 0],
    [403, 10005, 0],
    [429, 429, 0],
    [401, 10002, 1],
    [401, 401, 1],
    [403, 10002, 0],
    [500, 10002, 0]
  ]) {
    const harness = createHarness();
    await assert.rejects(harness.failure({ response: { status, data: { code, msg: "failure" } } }));
    assert.equal(harness.clearCount(), expected);
  }
  const harness = createHarness();
  const data = { code: 10002 };
  assert.equal(harness.success(data), data);
  assert.equal(harness.clearCount(), 0);
});

test("API failures are translated into the current language with msgParams", async () => {
  const harness = createHarness("en");
  const data = {
    code: contract.BIZ_CODE.AUTH_PASSWORD_LENGTH,
    msg: "旧文案",
    msgParams: { min: 6, max: 72 },
    data: null
  };
  await assert.rejects(harness.failure({ response: { status: 400, data } }), error => {
    assert.equal(error.msg, contract.apiMessage(data.code, "en", data.msgParams));
    assert.equal(error.data, null);
    assert.equal("message" in error, false);
    return true;
  });
  assert.equal(harness.clearCount(), 0);
});

test("network, timeout, proxy and cancellation failures keep distinct semantics", async () => {
  const harness = createHarness("en");
  for (const [failure, code] of [
    [{ code: "ERR_NETWORK" }, contract.BIZ_CODE.NETWORK_ERROR],
    [{ code: "ECONNABORTED" }, contract.BIZ_CODE.REQUEST_TIMEOUT],
    [{ code: "ETIMEDOUT" }, contract.BIZ_CODE.REQUEST_TIMEOUT],
    [{ response: { status: 500, data: "<html>private proxy text</html>" } }, 500],
    [{ response: { status: 503, data: {} } }, 503]
  ]) {
    await assert.rejects(harness.failure(failure), error => {
      assert.equal(error.code, code);
      assert.equal("messageKey" in error, false);
      assert.equal(error.msg, contract.apiMessage(code, "en"));
      assert.equal(error.data, null);
      return true;
    });
  }
  const canceled = { code: "ERR_CANCELED" };
  await assert.rejects(harness.failure(canceled), error => error === canceled);
  assert.equal(harness.clearCount(), 0);
});
