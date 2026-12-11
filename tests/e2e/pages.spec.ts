import { expect, test } from "@playwright/test";

test("administrator opens every built-in business page with real API data", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.name));
  await page.goto("/login");
  await page.getByPlaceholder("账号", { exact: true }).fill(process.env.E2E_ADMIN_USERNAME!);
  await page.getByPlaceholder("密码", { exact: true }).fill(process.env.E2E_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/);

  const pages = [
    ["/system/user/index", "/api/user"],
    ["/system/role/index", "/api/role"],
    ["/system/menu/index", "/api/menu"],
    ["/system/api-permission/index", "/api/role-api-permissions"],
    ["/monitor/online-user", "/api/online-logs"],
    ["/monitor/login-logs", "/api/login-logs"],
    ["/monitor/system-logs", "/api/system-logs"],
    ["/account-settings", "/api/mine"]
  ];
  for (const [path, api] of pages) {
    await test.step(path, async () => {
      const responsePromise = page.waitForResponse(
        response => new URL(response.url()).pathname === api
      );
      await page.goto(path);
      const response = await responsePromise;
      expect(response.status(), `${path} API status`).toBe(200);
      expect((await response.json()).code, `${path} business result`).toBe(0);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      if (path === "/account-settings") {
        await expect(page.getByLabel("用户名", { exact: true })).toHaveValue(
          process.env.E2E_ADMIN_USERNAME!
        );
      } else if (path !== "/welcome") {
        await expect(page.getByRole("table").first()).toBeVisible();
      }
    });
  }
  expect(pageErrors).toEqual([]);
});
