import { devices } from "@playwright/test";
import base from "./playwright.config";
export default {
  ...base,
  projects: [
    {
      name: "safari",
      testMatch: "zz-debug.spec.ts",
      use: devices["Desktop Safari"],
    },
    {
      name: "headers",
      testMatch: "zz-headers.spec.ts",
      use: devices["Desktop Chrome"],
    },
  ],
};
