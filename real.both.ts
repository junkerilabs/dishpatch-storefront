// @ts-nocheck
import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";
const start = (base.webServer as object[]);
export default defineConfig({
  testDir: "./real", testMatch: "both.spec.ts", reporter: [["list"]], timeout: 100_000, workers: 1,
  webServer: [...start, { command: "node real/front.mjs", port: 8443, reuseExistingServer: false }] as never,
  use: { trace: "off", channel: "chrome", headless: false, launchOptions: { args: ["--host-resolver-rules=MAP momo-staging.ozonerestro.com.np:443 127.0.0.1:8443"] } },
  projects: [
    { name: "computer", use: { viewport: { width: 1280, height: 900 } } },
    { name: "phone", use: { viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: "small", use: { viewport: { width: 360, height: 740 }, hasTouch: true } },
    { name: "android", use: { ...devices["Pixel 7"], channel: "chrome", deviceScaleFactor: 1 } },
  ],
});
