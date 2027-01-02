import { getClientConfig } from "@/api/generated/endpoints/client-config-controller/client-config-controller";
import { systemPage } from "@/lib/system-page";
import { tenantHeaders } from "@/lib/tenant";

// The pass-through between a restaurant's own admin and Stripe. Stripe sends
// every owner back to one address (the backend's STRIPE_ONBOARDING_RETURN_URL
// and its two neighbours), while each admin lives on its restaurant's own
// site. Before the owner leaves for Stripe, their site is noted in a cookie
// on that one address; when Stripe sends them back, they are sent on to it.
//
// The site is never read from a link. It is the browser's own Origin header
// on the way out, and the backend must know it as a restaurant's site, on
// the way out and again on the way back.

/** The one address Stripe returns to, when it is not the restaurant's own. */
export const returnOrigin = () => process.env.PAYMENTS_RETURN_ORIGIN || "";

const COOKIE = "pay_return";
const PATH = "/settings/payments";
/**
 * On a protected address the name starts with "__Host-". A browser takes such
 * a cookie only from the very address it is for, never from a neighbour under
 * the same domain, and asks in return that it is for the whole address.
 */
export const cookieName = (secure: boolean) =>
  secure ? `__Host-${COOKIE}` : COOKIE;
/** Stripe's set-up can take a while: papers have to be found. */
const KEEP_SECONDS = 4 * 60 * 60;

export type Noted = {
  /** "restaurant.example" or "demo.localhost:3000". */
  host: string;
  scheme: "http" | "https";
  locationId: string;
  /** The one-time word of a "connect an account you have" link, if any. */
  state?: string;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hostShape = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i;

/** A machine's own address, where development and the tests run. */
const isLocal = (host: string) =>
  /^([a-z0-9-]+\.)*localhost(:\d{1,5})?$/i.test(host);
/** Plain http is for a machine's own address only: an answer from Stripe never travels unprotected. */
const schemeFits = (scheme: string, host: string) =>
  scheme === "https" || (scheme === "http" && isLocal(host));
const stateShape = /^[\w.~-]{1,200}$/;

/**
 * Where Stripe keeps the pages an owner is sent to: its set-up links are on
 * the first, and "connect an account you have" is on the second.
 */
const STRIPE_HOSTS = ["accounts.stripe.com", "connect.stripe.com"];

/** Only Stripe's own pages for this are a place to send an owner. */
export function stripeAddress(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      STRIPE_HOSTS.includes(url.hostname) &&
      !url.username &&
      !url.password
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

/** What an Origin header says, if it is a plain site address. */
export function siteOf(
  origin: string | null,
): Omit<Noted, "locationId"> | undefined {
  const match = /^(https?):\/\/([^/?#@]+)$/.exec(origin ?? "");
  if (!match || !hostShape.test(match[2]) || !schemeFits(match[1], match[2]))
    return undefined;
  return { scheme: match[1] as Noted["scheme"], host: match[2].toLowerCase() };
}

export function encodeNoted(noted: Noted) {
  return Buffer.from(JSON.stringify(noted)).toString("base64url");
}

export function decodeNoted(value: string | undefined): Noted | undefined {
  if (!value) return undefined;
  try {
    const read = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    return typeof read.host === "string" &&
      hostShape.test(read.host) &&
      typeof read.scheme === "string" &&
      schemeFits(read.scheme, read.host) &&
      typeof read.locationId === "string" &&
      uuid.test(read.locationId)
      ? {
          host: read.host,
          scheme: read.scheme as Noted["scheme"],
          locationId: read.locationId,
          ...(typeof read.state === "string" && stateShape.test(read.state)
            ? { state: read.state }
            : {}),
        }
      : undefined;
  } catch {
    return undefined;
  }
}

export const isLocationId = (value: unknown): value is string =>
  typeof value === "string" && uuid.test(value);

/** Whether the backend knows this address as a restaurant's site. */
export async function isRestaurantSite(site: Omit<Noted, "locationId">) {
  try {
    // The backend answers only for an address it has as a restaurant's.
    await getClientConfig({
      headers: tenantHeaders(site.host, site.scheme),
      cache: "no-store",
    });
    return true;
  } catch {
    return false;
  }
}

export function notedCookie(noted: Noted | undefined, secure: boolean) {
  return [
    `${cookieName(secure)}=${noted ? encodeNoted(noted) : ""}`,
    `Path=${secure ? "/" : PATH}`,
    `Max-Age=${noted ? KEEP_SECONDS : 0}`,
    "HttpOnly",
    // Lax: Stripe's link back is a plain visit from another site.
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

/** The cookie's value on a request. */
export function notedOn(request: Request) {
  const found = new RegExp(
    `(?:^|;\\s*)${cookieName(isSecure(request))}=([^;]*)`,
  ).exec(request.headers.get("cookie") ?? "");
  return decodeNoted(found?.[1]);
}

/** The address the browser asked for, as the front door saw it. */
const hostOf = (request: Request) =>
  request.headers.get("host") ?? new URL(request.url).host;
const isSecure = (request: Request) =>
  (request.headers.get("x-forwarded-proto") ??
    new URL(request.url).protocol.replace(":", "")) === "https";

/** With a shared address set, only that address does the pass-through. */
export function isPassThroughHost(host: string | null) {
  const shared = returnOrigin();
  if (!shared) return true;
  try {
    return host === new URL(shared).host;
  } catch {
    return false;
  }
}
const nothingHere = () =>
  systemPage(404, "Page not found", "There is nothing at this address.");

export type Back = "return" | "refresh" | "connected";

/**
 * Stripe sent the owner back. They go on to the page of their own admin
 * that says where things stand, with what Stripe added to the address.
 */
export async function sendBack(request: Request, back: Back) {
  if (!isPassThroughHost(hostOf(request))) return nothingHere();
  const noted = notedOn(request);
  const secure = isSecure(request);
  if (!noted || !(await isRestaurantSite(noted)))
    return systemPage(
      200,
      "Go back to your restaurant’s admin",
      "We could not tell which restaurant you came from. Open your restaurant’s admin and choose Payments: it shows where the Stripe set-up stands.",
    );
  const to = new URL(`${noted.scheme}://${noted.host}/admin/payments/stripe`);
  to.searchParams.set("location", noted.locationId);
  to.searchParams.set("back", back);
  if (back === "connected") {
    const sent = new URL(request.url).searchParams;
    // Stripe's answer goes on only to the site that started this very
    // link: its one-time word must be the one noted on the way out.
    if (noted.state && sent.get("state") === noted.state) {
      for (const name of ["code", "state", "error"]) {
        const value = sent.get(name);
        if (value && value.length <= 200) to.searchParams.set(name, value);
      }
    } else to.searchParams.set("error", "not_this_link");
  }
  return new Response(null, {
    status: 303,
    headers: {
      Location: to.href,
      // Used once.
      "Set-Cookie": notedCookie(undefined, secure),
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ] ?? char,
  );

/**
 * The owner is on the way out to Stripe. Their site is noted, and a short
 * page takes them on: a page, not a redirect, because a form may only be
 * sent to addresses this site's security header names.
 */
export async function leaveForStripe(request: Request) {
  const refuse = (text: string) =>
    systemPage(400, "This did not start from your admin", text);
  if (!isPassThroughHost(hostOf(request))) return nothingHere();
  const site = siteOf(request.headers.get("origin"));
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return refuse("Open Payments in your restaurant’s admin and start again.");
  }
  const to = stripeAddress(form.get("to"));
  const locationId = form.get("location");
  if (!site || !to || !isLocationId(locationId))
    return refuse("Open Payments in your restaurant’s admin and start again.");
  if (!(await isRestaurantSite(site)))
    return refuse(
      "The address you came from is not a restaurant’s site we know. Open Payments in your restaurant’s admin and start again.",
    );
  // A "connect an account you have" link carries a one-time word.
  const word = new URL(to).searchParams.get("state");
  const state = word && stateShape.test(word) ? { state: word } : {};
  const safe = escapeHtml(to);
  return new Response(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0;url=${safe}">
<title>Going to Stripe</title>
<style>
body{margin:0;min-height:100svh;display:grid;place-content:center;padding:24px;
font:16px/1.5 system-ui,sans-serif;color:#1c1917;background:#fafaf9}
main{max-width:28rem}
h1{font-size:1.5rem;line-height:1.25;margin:0 0 .75rem}
p{margin:0;color:#57534e}
a{color:inherit;font-weight:700}
</style>
</head>
<body><main><h1>Going to Stripe</h1><p>Stripe’s page opens in a moment. <a href="${safe}">Continue to Stripe</a> if it does not.</p></main></body>
</html>`,
    {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Set-Cookie": notedCookie(
          { ...site, locationId, ...state },
          isSecure(request),
        ),
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}
