import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  outputDir: "../../test-results",
  workers: 1,
  timeout: 90_000,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://demo.localhost:3100",
    // Only for the stand-in picture host's own certificate.
    ignoreHTTPSErrors: true,
    actionTimeout: 15_000,
    trace: "retain-on-failure",
  },
});
