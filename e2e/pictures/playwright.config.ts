import { defineConfig } from "@playwright/test";
import local from "../../playwright.local.config";

export default defineConfig({
  ...local,
  webServer: { ...(local.webServer as object), cwd: process.cwd() } as typeof local.webServer,
  testDir: ".",
  globalSetup: undefined,
  reporter: "list",
  use: { ...local.use, trace: "off", acceptDownloads: true, actionTimeout: 20_000 },
  projects: local.projects?.filter(({ name }) => name === "desktop"),
});
