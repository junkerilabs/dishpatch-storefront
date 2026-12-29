import { devices } from "@playwright/test";
import base from "./playwright.config";
export default {
  ...base,
  projects: [
    {
      name: "debug",
      testMatch: "zz-debug.spec.ts",
      use: devices["Desktop Chrome"],
    },
  ],
};
