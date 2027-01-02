import { type APIRequestContext, expect, type Page } from "@playwright/test";

/** The seeded accounts of the backend's demo restaurant. */
export const accounts = {
  owner: "owner@demo.example",
  manager: "manager@demo.example",
  staff: "staff@demo.example",
  customer: "customer@demo.example",
};
export const password = process.env.E2E_SEED_PASSWORD ?? "";

/** The CSRF token, from the `__Host-` cookie or else from its old name. */
export async function csrfToken(request: APIRequestContext) {
  await request.get("/api/v1/auth/csrf");
  const { cookies } = await request.storageState();
  const named = (name: string) =>
    cookies.find((cookie) => cookie.name === name)?.value;
  return named("__Host-XSRF-TOKEN") ?? named("XSRF-TOKEN") ?? "";
}

// The backend allows only a few sign-ins a minute, so one is shared by every
// call a test file makes while its access token is fresh.
let ownerToken: { value: string; at: number } | undefined;
/** For a test that ends the owner's sessions, which this token is one of. */
export const forgetOwnerToken = () => {
  ownerToken = undefined;
};

/** Calls the API as the owner, through the storefront like a browser does. */
export async function asOwner(request: APIRequestContext) {
  const headers: Record<string, string> = {
    "X-XSRF-TOKEN": await csrfToken(request),
  };
  if (!ownerToken || Date.now() - ownerToken.at > 4 * 60_000) {
    const login = await request.post("/api/v1/auth/login", {
      // The token Cloudflare publishes for its test keys, which a local
      // backend has.
      headers: { ...headers, "X-Turnstile-Token": "XXXX.DUMMY.TOKEN.XXXX" },
      data: { email: accounts.owner, password },
    });
    expect(login.status(), await login.text()).toBe(200);
    ownerToken = { value: (await login.json()).accessToken, at: Date.now() };
  }
  headers.Authorization = `Bearer ${ownerToken.value}`;
  return headers;
}

/**
 * Orders cannot be deleted, so a test cancels what it placed. A cancelled
 * order leaves the open orders list.
 */
export async function cancelOrder(request: APIRequestContext, id: string) {
  const headers = await asOwner(request);
  const order = await request.get(`/api/v1/orders/${id}`, { headers });
  const change = await request.patch(`/api/v1/orders/${id}/status`, {
    headers: { ...headers, "If-Match": order.headers().etag ?? "" },
    data: { status: "CANCELLED" },
  });
  expect(change.status(), await change.text()).toBe(200);
}

// What `PUT /admin/locations/{id}` takes. It replaces the whole record, so
// everything the location already has is sent back with the one change.
const locationFields = [
  "name",
  "address",
  "phone",
  "email",
  "description",
  "timeZone",
  "taxRate",
  "restaurantFee",
  "deliveryFee",
  "minOrderAmount",
  "pickupMinOrderAmount",
  "deliveryMinOrderAmount",
  "preparationMinutes",
  "pickupPreparationMinutes",
  "deliveryPreparationMinutes",
  "lastOrderBufferMinutes",
  "acceptsPickup",
  "acceptsDelivery",
  "acceptingOrders",
  "autoAcceptOrders",
  "cateringInquiries",
];

type Location = Record<string, unknown> & {
  settings: {
    paymentMethods: Record<string, boolean>;
    [setting: string]: unknown;
  };
};

/** Changes part of a location, and returns it as it was before. */
async function changeLocation(
  request: APIRequestContext,
  locationId: string,
  change: (location: Location) => Record<string, unknown>,
) {
  const headers = await asOwner(request);
  const url = `/api/v1/admin/locations/${locationId}`;
  const read = await request.get(url, { headers });
  expect(read.status(), await read.text()).toBe(200);
  const location: Location = await read.json();
  const { settings } = location;
  const data: Record<string, unknown> = {
    paymentMethods: settings.paymentMethods,
    tips: settings.tips,
    socialLinks: settings.socialLinks,
    sendOrderEmails: settings.sendOrderEmails,
    scheduledOrders: settings.scheduledOrders,
  };
  for (const field of locationFields)
    if (location[field] !== undefined) data[field] = location[field];
  const changed = await request.put(url, {
    headers: { ...headers, "If-Match": read.headers().etag ?? "" },
    data: { ...data, ...change(location) },
  });
  expect(changed.status(), await changed.text()).toBe(200);
  return location;
}

/**
 * The demo restaurant takes cards only, and a local backend has no Stripe
 * keys. Turns "pay at pickup" on or off for a location and returns what it
 * was before, so the test can put it back.
 */
export async function setCashOnPickup(
  request: APIRequestContext,
  locationId: string,
  on: boolean,
) {
  const was = await changeLocation(request, locationId, ({ settings }) => ({
    paymentMethods: { ...settings.paymentMethods, cashOnPickup: on },
  }));
  return was.settings.paymentMethods.cashOnPickup;
}

/** Switches a location's online orders on or off, and returns what it was. */
export async function setAcceptingOrders(
  request: APIRequestContext,
  locationId: string,
  on: boolean,
) {
  const was = await changeLocation(request, locationId, () => ({
    acceptingOrders: on,
  }));
  return was.acceptingOrders === true;
}

/** Sets a location's tax rate and returns the one it had. */
export async function setTaxRate(
  request: APIRequestContext,
  locationId: string,
  taxRate: string,
) {
  const was = await changeLocation(request, locationId, () => ({ taxRate }));
  return String(was.taxRate);
}

/**
 * The demo restaurant opens at 9 am Chicago time and refuses a cart outside
 * its hours. Opens the location for the whole of today with a special day,
 * and returns the function that takes the special day away again.
 */
export async function openAllDay(
  request: APIRequestContext,
  locationId: string,
) {
  const headers = await asOwner(request);
  const read = await request.get(`/api/v1/admin/locations/${locationId}`, {
    headers,
  });
  expect(read.status(), await read.text()).toBe(200);
  const { timeZone, specialHours = [] } = await read.json();
  // en-CA writes a date as 2026-12-25.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone }).format(
    new Date(),
  );
  const url = `/api/v1/admin/locations/${locationId}/special-hours/${today}`;
  const was = specialHours.find((day: { date: string }) => day.date === today);
  const opened = await request.put(url, {
    headers,
    data: { opensAt: "00:00:00", closesAt: "23:59:00", note: "E2E test" },
  });
  expect(opened.status(), await opened.text()).toBeLessThan(300);
  return async () => {
    const again = await asOwner(request);
    const undone = was
      ? await request.put(url, { headers: again, data: was })
      : await request.delete(url, { headers: again });
    expect(undone.status(), await undone.text()).toBeLessThan(300);
  };
}

/**
 * Presses "Sign in" and sees it through, as a person would. The button waits
 * for the bot check, and the backend allows only a few sign-ins a minute from
 * one address. When the page says to wait, or to do the check again, this
 * waits until the page gives the button back and presses again.
 */
export async function pressSignIn(page: Page) {
  const button = page.getByRole("button", { name: "Sign in" });
  const wait = page.getByRole("alert").filter({ hasText: "Too many attempts" });
  const botCheck = page.getByText(
    /^(Complete the security check|The security check failed)/,
  );
  const settled = page
    .getByRole("heading", { name: /Orders|Staff only/ })
    .or(page.getByText("Incorrect email"));
  for (let press = 0; press < 4; press++) {
    await expect(button).toBeEnabled({ timeout: 90_000 });
    await button.click();
    // The answer: in, refused, or one of the two reasons to press again.
    await expect(wait.or(botCheck).or(settled).first()).toBeVisible({
      timeout: 20_000,
    });
    if (await settled.first().isVisible()) return;
  }
  throw new Error("Sign-in did not finish after four presses");
}
