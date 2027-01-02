import base from "./playwright.local.config";

// Pictures for a review. Never merged.
export default {
  ...base,
  testDir: "./e2e/pictures",
  projects: [
    {
      name: "pictures",
      use: {
        screenshot: "only-on-failure",
        actionTimeout: 15_000,
        navigationTimeout: 30_000,
      },
    },
  ],
};
