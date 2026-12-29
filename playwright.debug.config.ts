import { devices } from "@playwright/test";
import base from "./playwright.config";

const [mockApi, site] = [base.webServer ?? []].flat();
export default {
  ...base,
  webServer: [{ ...mockApi, env: { COOKIES_OVER_HTTP: "1" } }, site],
  projects: [
    {
      name: "iphone",
      testMatch: "zz-debug.spec.ts",
      use: devices["iPhone 15"],
    },
    {
      name: "firefox",
      testMatch: "zz-debug.spec.ts",
      use: {
        ...devices["Desktop Firefox"],
        viewport: { width: 412, height: 839 },
        hasTouch: true,
      },
    },
  ],
};
