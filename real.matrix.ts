// @ts-nocheck
import { defineConfig, devices } from "@playwright/test";
export default defineConfig({ testDir: "./real", testMatch: "matrix.spec.ts", reporter: [["list"]], timeout: 200_000, fullyParallel: true, workers: 4,
  use: { trace: "off", channel: "chrome" },
  projects: [ { name: "site rules", use: { viewport: { width: 1280, height: 900 } } }, { name: "rules off", use: { viewport: { width: 1280, height: 900 }, bypassCSP: true } }, { name: "phone", use: { viewport: { width: 390, height: 844 }, bypassCSP: true } }, { name: "android", use: { ...devices["Pixel 7"], channel: "chrome", bypassCSP: true } } ] });
