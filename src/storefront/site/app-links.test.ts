import { expect, test } from "vitest";
import { androidAppLinks, appleAppLinks, appStores } from "./app-links";

const certificate = Array(32).fill("AB").join(":");
const app = {
  iosAppId: "AB12CD34EF.com.momohouse.app",
  androidPackage: "com.momohouse.app",
  androidCertificates: [certificate],
  appStoreUrl: "https://apps.apple.com/us/app/momo-house/id1",
  playStoreUrl:
    "https://play.google.com/store/apps/details?id=com.momohouse.app",
};
const on = { features: { customerApp: true }, app };

test("the files name the restaurant's own app", () => {
  expect(appleAppLinks(on)).toEqual({
    applinks: {
      details: [
        {
          appIDs: ["AB12CD34EF.com.momohouse.app"],
          components: [
            { "/": "/menu" },
            { "/": "/orders/lookup" },
            { "/": "/verify-email" },
            { "/": "/confirm-email" },
            { "/": "/reset-password" },
          ],
        },
      ],
    },
  });
  expect(androidAppLinks(on)).toEqual([
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: "com.momohouse.app",
        sha256_cert_fingerprints: [certificate],
      },
    },
  ]);
  expect(appStores(on).map(({ label }) => label)).toEqual([
    "App Store",
    "Google Play",
  ]);
});

test.each([
  ["has no app", { features: { customerApp: true } }],
  ["turned its app off", { features: { customerApp: false }, app }],
  ["is on an older backend", { app }],
])("a restaurant that %s names and shows none", (_, restaurant) => {
  expect(appleAppLinks(restaurant)).toBeFalsy();
  expect(androidAppLinks(restaurant)).toBeFalsy();
  expect(appStores(restaurant)).toEqual([]);
});

test("an app in one store has one link, and only a store's page is one", () => {
  const restaurant = {
    ...on,
    app: {
      appStoreUrl: "https://apps.apple.com.example.com/app",
      playStoreUrl: app.playStoreUrl,
    },
  };
  expect(appStores(restaurant).map(({ label }) => label)).toEqual([
    "Google Play",
  ]);
  expect(appleAppLinks(restaurant)).toBeFalsy();
  expect(androidAppLinks(restaurant)).toBeFalsy();
});

test.each([
  ["an Apple id", { iosAppId: "com.momohouse.app" }],
  ["an Apple id", { iosAppId: "AB12CD34EF.*" }],
  ["a package", { androidPackage: "com.momohouse.app,evil" }],
  ["a fingerprint", { androidCertificates: ["AB:CD"] }],
])("what is not %s opens no links: %j", (_, change) => {
  const restaurant = { ...on, app: { ...app, ...change } };
  if ("iosAppId" in change) expect(appleAppLinks(restaurant)).toBeFalsy();
  else expect(androidAppLinks(restaurant)).toBeFalsy();
});
