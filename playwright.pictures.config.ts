import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

// Pictures for KAN-384. This branch is never merged.
export default defineConfig({
  ...base,
  testDir: "./e2e/pictures",
  timeout: 120_000,
  reporter: [["list"]],
  projects: [{ name: "pictures", use: devices["Desktop Chrome"] }],
});
