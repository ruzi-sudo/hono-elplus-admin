import { expect, test, type Page } from "@playwright/test";

async function login(page: Page) {
  await page.goto("/login");
  await page.getByPlaceholder("账号", { exact: true }).fill(process.env.E2E_ADMIN_USERNAME!);
  await page.getByPlaceholder("密码", { exact: true }).fill(process.env.E2E_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page).toHaveURL(/\/welcome$/);
}

test("menu 503 preserves credentials and an explicit retry returns to the business page", async ({
  page
}) => {
  await login(page);
  await page.goto("/system/user/index");
  await expect(page.getByRole("table").first()).toBeVisible();

  let failedRequests = 0;
  await page.route("**/api/get-async-routes", async route => {
    failedRequests++;
    await route.fulfill({
      status: 503,
      json: { code: 503, msg: "E2E menu service unavailable", data: null }
    });
  });
  await page.reload();
  await expect(page).toHaveURL(/\/error\/menu-load\?redirect=/);
  await expect(page.getByRole("heading", { name: "菜单加载失败", exact: true })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("登录状态已保留");
  await expect(page.getByRole("button", { name: "重试", exact: true })).toBeEnabled();
  // Only return presence checks: no credentials enter assertions or test artifacts.
  const credentialsRemain = await page.evaluate(() => ({
    token: document.cookie.split("; ").some(cookie => cookie.startsWith("authorized-token=")),
    tabs: document.cookie.split("; ").some(cookie => cookie.startsWith("multiple-tabs=")),
    identity: Boolean(localStorage.getItem("user-info"))
  }));
  expect(credentialsRemain).toEqual({ token: true, tabs: true, identity: true });
  expect(failedRequests).toBe(1);

  await page.unroute("**/api/get-async-routes");
  const menuResponse = page.waitForResponse(
    response => new URL(response.url()).pathname === "/api/get-async-routes"
  );
  await page.getByRole("button", { name: "重试", exact: true }).click();
  expect((await menuResponse).status()).toBe(200);
  await expect(page).toHaveURL(/\/system\/user\/index$/);
  await expect(page.getByRole("table").first()).toBeVisible();
  expect(failedRequests).toBe(1);
});

test("profile submission stays locked while pending and preserves edited input on failure", async ({
  page
}) => {
  await login(page);
  await page.goto("/account-settings");
  await expect(page.getByLabel("用户名", { exact: true })).toHaveValue(
    process.env.E2E_ADMIN_USERNAME!
  );
  const description = page.getByLabel("简介", { exact: true });
  const submit = page.getByRole("button", { name: "更新信息", exact: true });
  await expect(description).toBeEnabled();
  await description.fill("E2E unsaved profile description");
  // The failure is held until the browser has demonstrated the pending state.
  let release!: () => void;
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });
  let submissions = 0;
  await page.route("**/api/mine/update", async route => {
    submissions++;
    await gate;
    await route.fulfill({
      status: 503,
      json: { code: 503, msg: "E2E profile update unavailable", data: null }
    });
  });
  try {
    const submissionRequest = page.waitForRequest(
      request => new URL(request.url()).pathname === "/api/mine/update"
    );
    await submit.click();
    await submissionRequest;
    await expect(submit).toBeDisabled();
    await expect(description).toBeDisabled();
    // Native user interaction cannot resubmit a disabled button.
    await submit.evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
    expect(submissions).toBe(1);
  } finally {
    release();
  }
  await expect(page.getByText("E2E profile update unavailable", { exact: true })).toBeVisible();
  await expect(submit).toBeEnabled();
  await expect(description).toBeEnabled();
  await expect(description).toHaveValue("E2E unsaved profile description");
  await expect(page).toHaveURL(/\/account-settings$/);
  expect(submissions).toBe(1);
});
