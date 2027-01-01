import base from "./playwright.config";

export default {
  ...base,
  testDir: "./e2e/pictures",
  reporter: [["list"]] as [["list"]],
  projects: [{ name: "pictures", testMatch: "ideas.spec.ts" }],
};
