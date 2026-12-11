import { expect, test } from "@playwright/test";

test("language switching updates login, API requests and an already mounted user table", async ({
  page
}) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "语言", exact: true }).click();
  await page.getByRole("menuitem", { name: "English", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const username = page.getByPlaceholder("Username", { exact: true });
  await expect(username).toBeVisible();
  await username.fill(process.env.E2E_ADMIN_USERNAME!);
  await page.getByPlaceholder("Password", { exact: true }).fill(process.env.E2E_ADMIN_PASSWORD!);
  const loginResponse = page.waitForResponse(
    response => new URL(response.url()).pathname === "/api/login"
  );
  await page.getByRole("button", { name: "Login", exact: true }).click();
  const response = await loginResponse;
  expect(response.request().headers()["accept-language"]).toBe("en");
  expect(response.headers()["content-language"]).toBe("en");
  await expect(page).toHaveURL(/\/welcome$/);
  await page.goto("/system/user/index");
  await expect(page.getByRole("columnheader", { name: "Username", exact: true })).toBeVisible();
  for (const [path, heading] of [
    ["/system/role/index", "Role name"],
    ["/system/menu/index", "Menu name"],
    ["/monitor/login-logs", "Username"],
    ["/monitor/system-logs", "Module"]
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole("columnheader", { name: new RegExp(`^${heading}`) }).first()
    ).toBeVisible();
  }
  await page.goto("/system/user/index");
  await page.getByRole("button", { name: "Language", exact: true }).click();
  await page.getByRole("menuitem", { name: "简体中文", exact: true }).click();
  await page.goto("/account-settings");
  await expect(page.getByRole("heading", { name: "个人信息", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "更新信息", exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "更新信息", exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/system/user/index");
  await page.getByRole("button", { name: "语言", exact: true }).click();
  await page.getByRole("menuitem", { name: "English", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("button", { name: "Language", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Language", exact: true }).click();
  await page.getByRole("menuitem", { name: "简体中文", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(page.getByRole("columnheader", { name: "用户名", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(page.getByRole("columnheader", { name: "用户名", exact: true })).toBeVisible();
});
