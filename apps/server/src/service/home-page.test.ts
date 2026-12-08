import assert from "node:assert/strict";
import test from "node:test";
// @ts-expect-error Node's strip-types test runner requires the source extension.
import { isReachableHomePage, isValidHomePagePath, resolveUserHomePath, type HomePageCandidate } from "./home-page.ts";

const samplePages: HomePageCandidate[] = [
  {
    id: 1,
    parentId: 0,
    menuType: 0,
    path: "/",
    component: "layout/index.vue",
    status: 1,
    showLink: 1,
  },
  {
    id: 2,
    parentId: 1,
    menuType: 0,
    path: "/welcome",
    component: "views/welcome/index.vue",
    status: 1,
    showLink: 1,
  },
  {
    id: 5,
    parentId: 0,
    menuType: 0,
    path: "/system",
    component: null,
    status: 1,
    showLink: 1,
  },
  {
    id: 6,
    parentId: 5,
    menuType: 0,
    path: "/system/user/index",
    component: "views/system/user/index.vue",
    status: 1,
    showLink: 1,
  },
  {
    id: 7,
    parentId: 5,
    menuType: 0,
    path: "/system/hidden",
    component: "views/system/hidden/index.vue",
    status: 1,
    showLink: 0,
  },
  {
    id: 8,
    parentId: 0,
    menuType: 0,
    path: "/disabled-dir",
    component: null,
    status: 0,
    showLink: 1,
  },
  {
    id: 9,
    parentId: 8,
    menuType: 0,
    path: "/disabled-dir/page",
    component: "views/demo/index.vue",
    status: 1,
    showLink: 1,
  },
  {
    id: 10,
    parentId: 0,
    menuType: 0,
    path: "/hidden-dir",
    component: null,
    status: 1,
    showLink: 0,
  },
  {
    id: 11,
    parentId: 10,
    menuType: 0,
    path: "/hidden-dir/page",
    component: "views/demo/index.vue",
    status: 1,
    showLink: 1,
  },
  {
    id: 12,
    parentId: 6,
    menuType: 1,
    path: "/system/user/btn",
    component: "views/system/user/index.vue",
    status: 1,
    showLink: 1,
  },
];

test("isValidHomePagePath only accepts internal non-root paths", () => {
  assert.equal(isValidHomePagePath("/welcome"), true);
  assert.equal(isValidHomePagePath("/system/user/index"), true);
  assert.equal(isValidHomePagePath("/"), false);
  assert.equal(isValidHomePagePath(""), false);
  assert.equal(isValidHomePagePath(null), false);
  assert.equal(isValidHomePagePath("welcome"), false);
  assert.equal(isValidHomePagePath("//evil.example/phish"), false);
  assert.equal(isValidHomePagePath("https://evil.example"), false);
  assert.equal(isValidHomePagePath("/system/user index"), false);
});

test("isReachableHomePage checks leaf fields and entire ancestor chain", () => {
  assert.equal(isReachableHomePage(2, samplePages), true);
  assert.equal(isReachableHomePage(6, samplePages), true);

  // Root, directory without component, hidden page, button
  assert.equal(isReachableHomePage(1, samplePages), false);
  assert.equal(isReachableHomePage(5, samplePages), false);
  assert.equal(isReachableHomePage(7, samplePages), false);
  assert.equal(isReachableHomePage(12, samplePages), false);

  // Disabled or hidden ancestor directory makes child unreachable
  assert.equal(isReachableHomePage(9, samplePages), false);
  assert.equal(isReachableHomePage(11, samplePages), false);

  // Cyclic hierarchy returns false without hanging
  const cyclic: HomePageCandidate[] = [
    {
      id: 20,
      parentId: 21,
      menuType: 0,
      path: "/a",
      component: "views/a.vue",
      status: 1,
      showLink: 1,
    },
    {
      id: 21,
      parentId: 20,
      menuType: 0,
      path: "/b",
      component: null,
      status: 1,
      showLink: 1,
    },
  ];
  assert.equal(isReachableHomePage(20, cyclic), false);
});

test("resolveUserHomePath respects grants, admin role, and reachability", () => {
  // Regular role with valid granted home page
  assert.equal(
    resolveUserHomePath(
      [{ roleId: 3, code: "operator", homePageId: 6 }],
      samplePages,
      [{ roleId: 3, pageId: 6 }],
    ),
    "/system/user/index",
  );

  // Regular role whose home page is not granted is skipped
  assert.equal(
    resolveUserHomePath(
      [{ roleId: 3, code: "operator", homePageId: 6 }],
      samplePages,
      [],
    ),
    "",
  );

  // Admin role does not require explicit sys_role_pages row
  assert.equal(
    resolveUserHomePath(
      [{ roleId: 1, code: "admin", homePageId: 6 }],
      samplePages,
      [],
    ),
    "/system/user/index",
  );

  // Falls through to next role if earlier role points to an unreachable page
  assert.equal(
    resolveUserHomePath(
      [
        { roleId: 2, code: "broken", homePageId: 9 },
        { roleId: 3, code: "operator", homePageId: 6 },
      ],
      samplePages,
      [
        { roleId: 2, pageId: 9 },
        { roleId: 3, pageId: 6 },
      ],
    ),
    "/system/user/index",
  );
});
