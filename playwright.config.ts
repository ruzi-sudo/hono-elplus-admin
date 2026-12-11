import { defineConfig, devices } from "@playwright/test";

// The isolated integration runner owns service startup and seed credentials.
// Never load application env files or fall back to a developer's running services.
for (const name of [
  "E2E_BASE_URL",
  "E2E_ADMIN_USERNAME",
  "E2E_ADMIN_PASSWORD",
  "E2E_OPENAPI_URL",
  "E2E_OPENAPI_KEY"
] as const) {
  if (!process.env[name]?.trim()) {
    throw new Error(`${name} must be explicitly set by the isolated E2E runner`);
  }
}
const baseURL = new URL(process.env.E2E_BASE_URL!);
if (!["http:", "https:"].includes(baseURL.protocol)) {
  throw new Error("E2E_BASE_URL must be an HTTP(S) URL");
}
if (!["http:", "https:"].includes(new URL(process.env.E2E_OPENAPI_URL!).protocol)) {
  throw new Error("E2E_OPENAPI_URL must be an HTTP(S) URL");
}

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  forbidOnly: true,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  outputDir: ".local/test-results",
  reporter: [["list"], ["html", { open: "never", outputFolder: ".local/playwright-report" }]],
  use: {
    baseURL: baseURL.href,
    actionTimeout: 10_000,
    navigationTimeout: 30_000,
    locale: "zh-CN",
    // Authentication traces contain passwords and bearer tokens.
    trace: "off",
    screenshot: "only-on-failure"
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }]
});
