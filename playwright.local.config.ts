import { defineConfig, devices } from "@playwright/test";

// The real backend on this computer, with its demo restaurant. CI uses the
// stand-in backend instead (playwright.config.ts).
try {
  process.loadEnvFile(".env.e2e");
} catch {
  // No file: the settings come from the environment, or the defaults.
}
const api = new URL(process.env.E2E_API_ORIGIN ?? "http://localhost:8080");

// These tests place and cancel orders. They must never reach a shared backend.
if (!["localhost", "127.0.0.1", "[::1]"].includes(api.hostname))
  throw new Error(
    `E2E_API_ORIGIN is ${api.origin}. These tests change data, so they only run against a backend on this computer.`,
  );

export default defineConfig({
  testDir: "./e2e/local",
  outputDir: "test-results/local",
  globalSetup: "./e2e/local/global-setup.ts",
  forbidOnly: true,
  workers: 1,
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report/local" }],
  ],
  use: { baseURL: "http://demo.localhost:3200", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: devices["Desktop Chrome"] },
    // The phone boards are drawn at 390 px.
    {
      name: "phone",
      use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } },
    },
  ],
  webServer: {
    command: "npx next start --port 3200",
    url: "http://demo.localhost:3200/admin",
    // Nothing stands in front of this server here.
    env: {
      API_ORIGIN: api.origin,
      TRUSTED_PROXY_HOPS: "0",
      // The builders' pages, which are off on a real site.
      THEME_TOKENS_PAGE: "1",
      // The address for all restaurants: the backend takes no name before
      // "localhost" as its PROGRAM_APPROVAL_PAGE.
      PAYMENTS_RETURN_ORIGIN: "http://localhost:3200",
    },
    reuseExistingServer: false,
  },
});
