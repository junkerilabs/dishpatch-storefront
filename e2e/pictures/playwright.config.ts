import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  outputDir: "../../test-results",
  workers: 1,
  timeout: 240_000,
  reporter: "list",
  use: { ...devices["Desktop Chrome"], actionTimeout: 15_000 },
});
