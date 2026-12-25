import { type APIRequestContext, expect } from "@playwright/test";

/** The seeded accounts of the backend's demo restaurant. */
export const accounts = {
  owner: "owner@demo.example",
  manager: "manager@demo.example",
  staff: "staff@demo.example",
  customer: "customer@demo.example",
};
export const password = process.env.E2E_SEED_PASSWORD ?? "";

/** Calls the API as the owner, through the storefront like a browser does. */
export async function asOwner(request: APIRequestContext) {
  await request.get("/api/v1/auth/csrf");
  const cookies = await request.storageState();
  const csrf = cookies.cookies.find(({ name }) => name === "XSRF-TOKEN")?.value;
  const headers: Record<string, string> = { "X-XSRF-TOKEN": csrf ?? "" };
  const login = await request.post("/api/v1/auth/login", {
    headers,
    data: { email: accounts.owner, password },
  });
  expect(login.status(), await login.text()).toBe(200);
  headers.Authorization = `Bearer ${(await login.json()).accessToken}`;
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
  const headers = await asOwner(request);
  const url = `/api/v1/admin/locations/${locationId}`;
  const read = await request.get(url, { headers });
  expect(read.status(), await read.text()).toBe(200);
  const location = await read.json();
  const { settings } = location;
  const was: boolean = settings.paymentMethods.cashOnPickup;
  if (was === on) return was;
  const data: Record<string, unknown> = {
    paymentMethods: { ...settings.paymentMethods, cashOnPickup: on },
    tips: settings.tips,
    socialLinks: settings.socialLinks,
    sendOrderEmails: settings.sendOrderEmails,
    scheduledOrders: settings.scheduledOrders,
  };
  for (const field of locationFields)
    if (location[field] !== undefined) data[field] = location[field];
  const change = await request.put(url, {
    headers: { ...headers, "If-Match": read.headers().etag ?? "" },
    data,
  });
  expect(change.status(), await change.text()).toBe(200);
  return was;
}
