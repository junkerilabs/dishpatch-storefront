import { devices } from "@playwright/test";
import base from "./playwright.config";

export default {
  ...base,
  testDir: "./e2e/pictures",
  projects: [
    { name: "desktop", testMatch: "pages.spec.ts", use: devices["Desktop Chrome"] },
    { name: "phone", testMatch: "pages.spec.ts", use: devices["Pixel 7"] },
  ],
};
