import { defineConfig, devices } from "@playwright/test";

// A few checks against a site that is already running, after a deploy:
//   SMOKE_SITES=https://one.example.test,https://two.example.test npm run test:smoke
// It starts no server and changes nothing on the site.
export default defineConfig({
  testDir: "./e2e/smoke",
  forbidOnly: true,
  workers: 1,
  reporter: [["list"]],
  use: { trace: "off" },
  projects: [{ name: "smoke", use: devices["Desktop Chrome"] }],
});
