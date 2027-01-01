import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.local.config";

// This branch is never merged.
export default defineConfig({
  ...base,
  use: { ...base.use, actionTimeout: 10_000 },
  testDir: "./e2e/pictures",
  timeout: 420_000,
  reporter: [["list"]],
  projects: [{ name: "pictures", use: devices["Desktop Chrome"] }],
});
