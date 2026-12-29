import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

// DS-83: every storefront page in every theme, at five widths, with one
// gallery of the pictures. It is long, so it runs when asked and not with
// each pull request:
//   npm run build:e2e && npm run test:themes
//   THEME=himal,olea npm run test:themes     (one theme or a few)
//   WIDTHS=390,1280 npm run test:themes      (some widths)
// The pictures and the page that lists them are written to theme-gallery/.
export default defineConfig({
  ...base,
  testDir: "./e2e/themes",
  outputDir: "./test-results/themes",
  timeout: 900_000,
  reporter: [["list"]],
  projects: [{ name: "themes", use: devices["Desktop Chrome"] }],
  globalTeardown: "./e2e/themes/gallery.ts",
});
