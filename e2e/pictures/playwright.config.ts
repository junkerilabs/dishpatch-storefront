import { defineConfig } from "@playwright/test";
import local from "../../playwright.local.config";

export default defineConfig({
  ...local,
  testDir: ".",
  globalSetup: undefined,
  reporter: "list",
  use: { ...local.use, trace: "off", acceptDownloads: true },
  projects: local.projects?.filter(({ name }) => name === "desktop"),
});
