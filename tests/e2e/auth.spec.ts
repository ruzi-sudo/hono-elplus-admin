import { expect, test } from "@playwright/test";

const username = process.env.E2E_ADMIN_USERNAME!;
const password = process.env.E2E_ADMIN_PASSWORD!;

test("wrong password leaves no identity and a corrected login survives reload", async ({
  page
}) => {
  await page.goto("/login");
  await page.getByPlaceholder("账号", { exact: true }).fill(username);
  await page.getByPlaceholder("密码", { exact: true }).fill("incorrect-e2e-password");
  const failedLogin = page.waitForResponse(
    response =>
      new URL(response.url()).pathname === "/api/login" && response.request().method() === "POST"
  );
  await page.getByRole("button", { name: "登录", exact: true }).click();
  const rejected = await failedLogin;
  expect(rejected.status()).toBe(400);
  const failure = await rejected.json();
  expect(failure.code).not.toBe(0);
  await expect(page.getByText(failure.msg, { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => Boolean(localStorage.getItem("user-info")))).toBe(false);
  expect((await page.request.get("/api/mine")).status()).toBe(401);

  await page.getByPlaceholder("密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page).toHaveURL(/\/welcome$/);
  await page.goto("/account-settings");
  await expect(page.getByLabel("用户名", { exact: true })).toHaveValue(username);
  const restored = page.waitForResponse(
    response =>
      new URL(response.url()).pathname === "/api/mine" && response.request().method() === "GET"
  );
  await page.reload();
  const mine = await restored;
  expect(mine.status()).toBe(200);
  // Navigation can discard CDP response bodies; the rendered profile verifies the identity.
  await expect(page).toHaveURL(/\/account-settings$/);
  await expect(page.getByLabel("用户名", { exact: true })).toHaveValue(username);
  await page.goto("/");
  await page.getByText(username, { exact: true }).click();
  await page.getByRole("menuitem", { name: "退出系统" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("anonymous visitors are redirected from a protected page @smoke", async ({ page }) => {
  await page.goto("/account-settings");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByPlaceholder("账号", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "登录", exact: true })).toBeVisible();
  await expect(page.getByLabel("用户名", { exact: true })).toHaveCount(0);

  const response = await page.request.get("/api/mine");
  expect(response.status()).toBe(401);
});

test("administrator can log in, view their identity and revoke the session on logout @smoke", async ({
  page
}) => {
  await page.goto("/login");
  await page.getByPlaceholder("账号", { exact: true }).fill(username);
  await page.getByPlaceholder("密码", { exact: true }).fill(password);

  const loginResponsePromise = page.waitForResponse(
    response =>
      new URL(response.url()).pathname === "/api/login" && response.request().method() === "POST"
  );
  await page.getByRole("button", { name: "登录", exact: true }).click();
  const loginResponse = await loginResponsePromise;
  expect(loginResponse.status()).toBe(200);
  const login = await loginResponse.json();
  expect(login.code).toBe(0);
  expect(login.data.username).toBe(username);
  expect(login.data.roles).toContain("admin");
  const accessToken: string = login.data.accessToken;
  expect(typeof accessToken).toBe("string");
  expect(accessToken.length).toBeGreaterThan(0);
  await expect(page).not.toHaveURL(/\/login$/);
  await expect(page.getByText(username, { exact: true })).toBeVisible();

  const mineResponsePromise = page.waitForResponse(
    response =>
      new URL(response.url()).pathname === "/api/mine" && response.request().method() === "GET"
  );
  await page.goto("/account-settings");
  const mineResponse = await mineResponsePromise;
  expect(mineResponse.status()).toBe(200);
  const mine = await mineResponse.json();
  expect(mine.code).toBe(0);
  expect(mine.data.username).toBe(username);
  await expect(page).toHaveURL(/\/account-settings$/);
  await expect(page.getByLabel("用户名", { exact: true })).toHaveValue(username);

  await page.goto("/");
  await page.getByText(username, { exact: true }).click();
  const logoutResponsePromise = page.waitForResponse(
    response =>
      new URL(response.url()).pathname === "/api/logout" && response.request().method() === "POST"
  );
  await page.getByRole("menuitem", { name: "退出系统" }).click();
  const logoutResponse = await logoutResponsePromise;
  expect(logoutResponse.status()).toBe(200);
  expect((await logoutResponse.json()).code).toBe(0);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "登录", exact: true })).toBeVisible();

  const revoked = await page.request.get("/api/mine", {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  expect(revoked.status()).toBe(401);
  await page.goto("/account-settings");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel("用户名", { exact: true })).toHaveCount(0);
});
