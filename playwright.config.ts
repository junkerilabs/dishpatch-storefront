import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: true,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: "http://demo.localhost:3100", trace: "retain-on-failure" },
  projects: [
    {
      name: "server",
      testMatch: "server.spec.ts",
      use: { baseURL: "http://localhost:3100" },
    },
    {
      name: "desktop",
      testMatch: "stack.spec.ts",
      use: devices["Desktop Chrome"],
    },
    { name: "phone", testMatch: "stack.spec.ts", use: devices["Pixel 7"] },
  ],
  webServer: [
    {
      command: "node e2e/mock-api.ts",
      url: "http://localhost:4010/health",
      reuseExistingServer: false,
    },
    {
      command: "npx next start --port 3100",
      url: "http://demo.localhost:3100/admin",
      env: { API_ORIGIN: "http://localhost:4010" },
      reuseExistingServer: false,
    },
  ],
});
