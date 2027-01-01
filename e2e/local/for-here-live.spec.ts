import {
  type APIRequestContext,
  expect,
  type Page,
  request as requests,
  test,
} from "@playwright/test";
import { watch } from "../check-page";
import {
  accounts,
  asOwner,
  cancelOrder,
  csrfToken,
  password,
  pressSignIn,
} from "./backend";

// KAN-476: an order to eat here, taken at a paired till, goes from new to
// served on the admin's orders page, against the real backend. Unpaid, it
// waits for its payment at the till (KAN-478).
const api = process.env.E2E_API_ORIGIN ?? "http://localhost:8080";
const pin = "4071";

const row = (page: Page, number: string) =>
  page
    .locator("[data-order]")
    .filter({ visible: true })
    .filter({ hasText: `#${number}` });
const once = () => ({ "Idempotency-Key": crypto.randomUUID() });

let undo: (() => Promise<unknown>)[] = [];
test.afterEach(async () => {
  for (const step of undo.reverse()) await step();
  undo = [];
});

/** Pairs a till, with staff signed in on it by their PIN. */
async function pairTill(request: APIRequestContext, locationId: string) {
  const owner = await asOwner(request);
  const admin = `/api/v1/admin/locations/${locationId}`;
  const made = await request.post(`${admin}/device-pairing-codes`, {
    headers: owner,
    data: { name: "E2E till", kind: "TILL" },
  });
  expect(made.status(), await made.text()).toBeLessThan(300);
  const { code } = await made.json();

  // The till is another device: it has none of the browser's cookies.
  const till = await requests.newContext({
    baseURL: api,
    extraHTTPHeaders: { "X-Tenant": "demo" },
  });
  undo.push(() => till.dispose());
  const post = async (path: string, data: object, token?: string) => {
    const answer = await till.post(path, {
      headers: {
        ...once(),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      data,
    });
    expect(answer.status(), await answer.text()).toBeLessThan(300);
    return answer.json();
  };
  const paired = await post("/api/v1/auth/device/pairing", { code });
  undo.push(async () => {
    const list = await request.get(`${admin}/devices`, {
      headers: await asOwner(request),
    });
    for (const { id, name } of (await list.json()).content)
      if (name === "E2E till")
        await request.delete(`${admin}/devices/${id}`, {
          headers: await asOwner(request),
        });
  });
  const device = await post("/api/v1/auth/device", {
    credential: paired.credential,
  });

  const signedIn = await request.post("/api/v1/auth/login", {
    headers: {
      "X-XSRF-TOKEN": await csrfToken(request),
      "X-Turnstile-Token": "XXXX.DUMMY.TOKEN.XXXX",
    },
    data: { email: accounts.staff, password },
  });
  expect(signedIn.status(), await signedIn.text()).toBe(200);
  const { accessToken } = await signedIn.json();
  const set = await request.put("/api/v1/me/pin", {
    headers: {
      "X-XSRF-TOKEN": await csrfToken(request),
      Authorization: `Bearer ${accessToken}`,
    },
    data: { pin },
  });
  expect(set.status(), await set.text()).toBeLessThan(300);

  const cashier = await post(
    "/api/v1/device/pin-sign-in",
    { pin },
    device.accessToken,
  );
  return (path: string, data: object) => post(path, data, cashier.accessToken);
}

test("an order to eat here, taken at the till, is served from the orders page once it is paid", async ({
  page,
  request,
}) => {
  const problems = watch(page);
  const [{ id: locationId }] = (
    await (await request.get("/api/v1/locations")).json()
  ).content;
  const menu = await (
    await request.get(`/api/v1/locations/${locationId}/menu`)
  ).json();
  const atTheTill = await pairTill(request, locationId);
  const order = await atTheTill(
    `/api/v1/locations/${locationId}/staff-orders`,
    {
      fulfillment: "FOR_HERE",
      label: "Table 4",
      lines: [{ itemId: menu.categories[0].items[0].id, quantity: 1 }],
    },
  );
  let served = false;
  undo.push(async () => {
    if (!served) await cancelOrder(request, order.id);
  });

  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.staff);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  const mine = row(page, order.orderNumber);
  const press = (name: RegExp) => mine.getByRole("button", { name }).click();

  await press(/Start preparing/);
  await expect(mine).toContainText("Preparing");
  await press(/Mark ready/);
  await expect(mine).toContainText("Ready");

  // Nobody has paid yet, so it can't be handed over.
  await press(/Served/);
  await expect(
    page.getByText("Take the payment at the till first").first(),
  ).toBeVisible();
  await expect(mine).toContainText("Ready");

  await atTheTill(`/api/v1/orders/${order.id}/card-machine-payments`, {
    reference: "4242",
  });
  await expect(mine).toContainText("Paid by card");
  await press(/Served/);
  // A finished order leaves the list of open ones.
  await expect(mine).toHaveCount(0);
  served = true;
  const now = await request.get(`/api/v1/orders/${order.id}`, {
    headers: await asOwner(request),
  });
  expect((await now.json()).status).toBe("SERVED");
  expect(problems).toEqual([]);
});
