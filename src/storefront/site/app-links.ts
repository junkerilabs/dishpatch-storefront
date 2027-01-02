import type { ClientConfigResponse } from "@/api/generated/model";

// The restaurant's own ordering app (KAN-431): which app may open this
// website's links on a phone, and where to get it. An operator gives the
// backend the app's ids and pages, and a restaurant may have none.

/**
 * The pages that open in the app where it is installed. Each has a screen
 * there, and the app lists the same ones (apps/customer/store.ts in the apps
 * repository). Every other page stays in the browser.
 */
const linkedPages = [
  "/menu",
  "/orders/lookup",
  "/verify-email",
  "/confirm-email",
  "/reset-password",
];

/** The restaurant's app, while it takes orders. */
const appOf = ({ app, features }: ClientConfigResponse) =>
  features?.customerApp === true ? app : undefined;

// Links with a token in them open in the app these name, so anything that is
// not an app's id as Apple and Google write it names none.
const appleId = /^[A-Z0-9]{10}\.[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const androidId = /^[A-Za-z]\w*(\.[A-Za-z]\w*)+$/;
const fingerprint = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/i;

/** What an iPhone asks for, at /.well-known/apple-app-site-association. */
export function appleAppLinks(restaurant: ClientConfigResponse) {
  const id = appOf(restaurant)?.iosAppId ?? "";
  return (
    appleId.test(id) && {
      applinks: {
        details: [
          {
            appIDs: [id],
            components: linkedPages.map((page) => ({ "/": page })),
          },
        ],
      },
    }
  );
}

/** What an Android phone asks for, at /.well-known/assetlinks.json. */
export function androidAppLinks(restaurant: ClientConfigResponse) {
  const app = appOf(restaurant);
  const certificates = app?.androidCertificates?.filter((one) =>
    fingerprint.test(one),
  );
  if (!androidId.test(app?.androidPackage ?? "") || !certificates?.length)
    return undefined;
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: app?.androidPackage,
        sha256_cert_fingerprints: certificates,
      },
    },
  ];
}

const storePage = (host: string, url: string | undefined) =>
  url?.startsWith(`https://${host}/`) ? url : undefined;

/** The app's pages in the stores, for the footer. */
export function appStores(restaurant: ClientConfigResponse) {
  const app = appOf(restaurant);
  return [
    {
      label: "App Store",
      href: storePage("apps.apple.com", app?.appStoreUrl),
    },
    {
      label: "Google Play",
      href: storePage("play.google.com", app?.playStoreUrl),
    },
  ].filter((store): store is { label: string; href: string } => !!store.href);
}

/** One of the two files. The phone keeps it for a while by itself. */
export const linkFile = (content: object | undefined | false) =>
  content
    ? Response.json(content, { headers: { "Cache-Control": "no-cache" } })
    : new Response(null, { status: 404 });
