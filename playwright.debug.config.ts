import { devices } from "@playwright/test";
import base from "./playwright.config";

const [mockApi, site] = [base.webServer ?? []].flat();
export default {
  ...base,
  fullyParallel: true,
  workers: 6,
  webServer: [{ ...mockApi, env: { COOKIES_OVER_HTTP: "1" } }, site],
  projects: [
    {
      name: "debug",
      testMatch: "zz-debug.spec.ts",
      use: devices["iPhone 15"],
    },
  ],
};
