import { defineConfig, devices } from "@playwright/test";

const browserTests = [
  "speed.spec.ts",
  "keyboard.spec.ts",
  "photos.spec.ts",
  "stack.spec.ts",
  "theme.spec.ts",
  "theme-boards.spec.ts",
  "site.spec.ts",
  "menu.spec.ts",
  "menu-layouts.spec.ts",
  "cart.spec.ts",
  "checkout.spec.ts",
  "guest-sign-in.spec.ts",
  "guest-password.spec.ts",
  "guest-email-links.spec.ts",
  "guest-account.spec.ts",
  "guest-orders.spec.ts",
  "guest-rewards.spec.ts",
  "guest-contact.spec.ts",
  "guest-reserve.spec.ts",
  "guest-announcements.spec.ts",
  "guest-locations.spec.ts",
  "guest-problems.spec.ts",
  "guest-order-details.spec.ts",
  "guest-no-orders.spec.ts",
  "card-payment.spec.ts",
  "card-first.spec.ts",
  "track.spec.ts",
  "scheduled-order.spec.ts",
  "admin-kit.spec.ts",
  "admin-sign-in.spec.ts",
  "admin-shell.spec.ts",
  "admin-operator.spec.ts",
  "admin-operator-printers.spec.ts",
  "admin-orders.spec.ts",
  "admin-order.spec.ts",
  "admin-kitchen.spec.ts",
  "admin-dashboard.spec.ts",
  "admin-menu.spec.ts",
  "admin-customers.spec.ts",
  "admin-reviews.spec.ts",
  "admin-settings.spec.ts",
  "admin-printers.spec.ts",
  "admin-stations.spec.ts",
  "admin-locations.spec.ts",
  "admin-delivery-zones.spec.ts",
  "admin-promos.spec.ts",
  "admin-rewards.spec.ts",
  "admin-members.spec.ts",
  "admin-reports.spec.ts",
  "admin-team.spec.ts",
  "admin-payments.spec.ts",
  "admin-stripe.spec.ts",
  "admin-flags.spec.ts",
  "admin-website.spec.ts",
  "admin-site-design.spec.ts",
];

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: true,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: "http://demo.localhost:3100", trace: "retain-on-failure" },
  projects: [
    {
      name: "server",
      testMatch: "server.spec.ts",
      use: { baseURL: "http://localhost:3100" },
    },
    {
      name: "desktop",
      testMatch: browserTests,
      use: devices["Desktop Chrome"],
    },
    { name: "phone", testMatch: browserTests, use: devices["Pixel 7"] },
  ],
  webServer: [
    {
      command: "node e2e/mock-api.ts",
      url: "http://localhost:4010/health",
      reuseExistingServer: false,
    },
    {
      command: "npx next start --port 3100",
      url: "http://demo.localhost:3100/admin",
      // One front door, as in production: the last X-Forwarded-For entry counts.
      env: {
        API_ORIGIN: "http://localhost:4010",
        TRUSTED_PROXY_HOPS: "1",
        // The builders' token page, which is off on a real site.
        THEME_TOKENS_PAGE: "1",
        // The stand-in picture storage. The build needs the same value.
        MEDIA_UPLOAD_ORIGIN: "http://localhost:4010",
        // The one address Stripe returns to. The build needs the same value.
        PAYMENTS_RETURN_ORIGIN: "http://pay.localhost:3100",
        // Where operators come from: the mock backend's stand-in console.
        OPERATOR_CONSOLE_ORIGIN: "http://localhost:4010",
        // Photos from the stand-in picture storage are resized, and no
        // others. The build needs the same values.
        PHOTO_RESIZE: "1",
        MEDIA_PUBLIC_ORIGIN: "http://localhost:4010",
      },
      reuseExistingServer: false,
    },
  ],
});
