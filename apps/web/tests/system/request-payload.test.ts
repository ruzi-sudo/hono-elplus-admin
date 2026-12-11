import assert from "node:assert/strict";
import { test } from "node:test";
import { statusFilter } from "../../src/views/system/request-payload.ts";
import { menuPayload } from "../../src/views/system/menu/utils/payload.ts";

test("status filters omit empty selection and preserve both status values", () => {
  assert.equal(statusFilter(""), undefined);
  for (const value of [0, "0"]) assert.equal(statusFilter(value), 0);
  for (const value of [1, "1"]) assert.equal(statusFilter(value), 1);
});

test("menu transport contains numeric flags and excludes dialog fields without mutating input", () => {
  const form = {
    id: 9,
    higherMenuOptions: [{ id: 1 }],
    menuType: 0,
    parentId: 1,
    title: "User",
    name: "SystemUser",
    path: "/system/user/index",
    component: "views/system/user/index.vue",
    rank: 2,
    redirect: "",
    icon: "",
    extraIcon: "",
    enterTransition: "",
    leaveTransition: "",
    activePath: "",
    auths: "",
    keepAlive: true,
    hiddenTag: false,
    fixedTag: true,
    showLink: true,
    showParent: false,
    status: 1
  };
  const payload = menuPayload(form);
  assert.equal(payload.keepAlive, 1);
  assert.equal(payload.hiddenTag, 0);
  assert.equal(payload.fixedTag, 1);
  assert.equal(payload.showLink, 1);
  assert.equal(payload.showParent, 0);
  assert.equal(payload.title, form.title);
  assert.equal(payload.parentId, 1);
  assert.equal("id" in payload, false);
  assert.equal("higherMenuOptions" in payload, false);
  assert.equal(form.keepAlive, true);
  assert.equal(form.higherMenuOptions.length, 1);
});
