import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as validation from "../../../../packages/shared/src/validation/index.ts";

function harness(api: Record<string, (...args: any[]) => any> = {}) {
  const messages = [];
  let mounted;
  let clears = 0;
  const modules = {
    vue: {
      reactive: value => value,
      ref: value => ({ value }),
      shallowRef: value => ({ value }),
      watch: () => {},
      onMounted: fn => (mounted = fn)
    },
    "@/utils/message": { message: (text, options) => messages.push({ text, ...options }) },
    "@/api/user": {
      getMine: async () => ({ code: 0, data: { id: 1, username: "user", remark: "existing" } }),
      ...api
    },
    "@pureadmin/utils": {},
    "@/store/modules/user": { useUserStoreHook: () => ({ clearLoginState: () => clears++ }) },
    "@hono-elplus-admin/shared/validation": validation,
    "vue-i18n": { useI18n: () => ({ t: key => key, locale: { value: "zh" } }) },
    "@/utils/zod-form": { zodFormRule: () => ({}) }
  };
  const sfc = readFileSync(
    new URL("../../src/views/account-settings/components/Profile.vue", import.meta.url),
    "utf8"
  );
  const source =
    sfc.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1] +
    "\nexports.model = { onSubmit, handleResetPassword, loadProfile, userInfos, passwordForm, passwordFormRef, loading, loadFailed, saving, resettingPassword, passwordDialogVisible };";
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS }
  }).outputText;
  const exports = {} as any;
  runInNewContext(output, { exports, require: name => modules[name], defineOptions() {} });
  return { model: exports.model, mount: () => mounted(), messages, clears: () => clears };
}

test("profile update locks concurrent submits and preserves input after rejection", async () => {
  let reject;
  let calls = 0;
  const app = harness({
    updateMine: () => {
      calls++;
      return new Promise((_, fail) => {
        reject = fail;
      });
    }
  });
  await app.mount();
  app.model.userInfos.description = "unsaved";
  const form = { validate: async () => true };
  const pending = app.model.onSubmit(form);
  await Promise.resolve();
  await app.model.onSubmit(form);
  assert.equal(calls, 1);
  assert.equal(app.model.saving.value, true);
  reject(new Error("unavailable"));
  await pending;
  assert.equal(app.model.saving.value, false);
  assert.equal(app.model.userInfos.description, "unsaved");
  assert.equal(app.messages.at(-1).type, "error");
});

test("password failure preserves input and dialog, success alone clears session", async () => {
  let fail = true;
  const app = harness({
    resetMinePassword: async () => {
      if (fail) throw new Error("unavailable");
      return { code: 0 };
    }
  });
  await app.mount();
  app.model.passwordFormRef.value = { validate: async () => true };
  app.model.passwordForm.currentPassword = "old";
  app.model.passwordDialogVisible.value = true;
  await app.model.handleResetPassword();
  assert.equal(app.model.passwordForm.currentPassword, "old");
  assert.equal(app.model.passwordDialogVisible.value, true);
  assert.equal(app.model.resettingPassword.value, false);
  assert.equal(app.clears(), 0);
  fail = false;
  await app.model.handleResetPassword();
  assert.equal(app.clears(), 1);
  assert.equal(app.model.passwordDialogVisible.value, false);
});

test("profile initialization failure is visible and can recover on retry", async () => {
  let fail = true;
  const app = harness({
    getMine: async () => {
      if (fail) throw new Error("offline");
      return { code: 0, data: { id: 1 } };
    }
  });
  await app.mount();
  assert.equal(app.model.loadFailed.value, true);
  assert.equal(app.model.loading.value, false);
  assert.equal(app.messages[0].type, "error");
  fail = false;
  await app.model.loadProfile();
  assert.equal(app.model.loadFailed.value, false);
  assert.equal(app.model.userInfos.id, 1);
});

test("password reset locks duplicate submits until the request settles", async () => {
  let resolve;
  let calls = 0;
  const app = harness({
    resetMinePassword: () => {
      calls++;
      return new Promise(done => {
        resolve = done;
      });
    }
  });
  await app.mount();
  app.model.passwordFormRef.value = { validate: async () => true };
  const pending = app.model.handleResetPassword();
  await Promise.resolve();
  await app.model.handleResetPassword();
  assert.equal(calls, 1);
  assert.equal(app.model.resettingPassword.value, true);
  resolve({ code: 0 });
  await pending;
  assert.equal(app.model.resettingPassword.value, false);
});
