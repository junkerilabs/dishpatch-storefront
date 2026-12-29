import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

// DS-85: the browser suite in the browsers guests and owners use besides
// Chrome, on a desktop and at a phone's size, and in Chrome at 200% zoom.
// It is long, so it runs when asked and not with each pull request
// (.github/workflows/browsers.yml, or here):
//   npm run build:e2e && npm run test:engines -- --project=firefox
const { testMatch } = base.projects?.find(({ name }) => name === "desktop") ?? {
  testMatch: [],
};
const [mockApi, site] = [base.webServer ?? []].flat();
const phone = devices["Pixel 7"];

export default defineConfig({
  ...base,
  outputDir: "./test-results/engines",
  // Only Chromium can slow the processor and the line for the speed budget.
  testIgnore: ["speed.spec.ts", "photos.spec.ts"],
  // These tests run over http, where Safari's engine drops Secure cookies.
  webServer: [{ ...mockApi, env: { COOKIES_OVER_HTTP: "1" } }, site],
  projects: [
    { name: "firefox", use: devices["Desktop Firefox"] },
    // Playwright gives Firefox no phone mode: a phone's screen and touch only.
    {
      name: "firefox-phone",
      use: {
        ...devices["Desktop Firefox"],
        viewport: phone.viewport,
        hasTouch: true,
      },
    },
    { name: "safari", use: devices["Desktop Safari"] },
    { name: "iphone", use: devices["iPhone 15"] },
    { name: "edge", use: { ...devices["Desktop Edge"], channel: "msedge" } },
    { name: "edge-phone", use: { ...phone, channel: "msedge" } },
    // A 1280 by 720 window at 200%: half the CSS pixels, each twice the size.
    {
      name: "zoom",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 640, height: 360 },
        deviceScaleFactor: 2,
      },
    },
  ].map((project) => ({ ...project, testMatch })),
});
