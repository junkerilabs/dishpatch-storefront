import { expect, test } from "@playwright/test";
import { besideBoard, boardsDir } from "../boards";
import { checkPage, watch } from "../check-page";
import {
  asOwner,
  cancelOrder,
  csrfToken,
  openAllDay,
  setCashOnPickup,
} from "./backend";

let undo: (() => Promise<unknown>)[] = [];
test.afterEach(async () => {
  for (const step of undo.reverse()) await step();
  undo = [];
});

test("a guest orders from the menu to a placed order, and the total is the one quoted", async ({
  page,
  request,
  browser,
}) => {
  const [location] = (await (await request.get("/api/v1/locations")).json())
    .content;
  const cashWas = await setCashOnPickup(request, location.id, true);
  undo.push(() => setCashOnPickup(request, location.id, cashWas));
  undo.push(await openAllDay(request, location.id));
  const menu = await (
    await request.get(`/api/v1/locations/${location.id}/menu`)
  ).json();
  const dish = menu.categories
    .flatMap((category: { items?: object[] }) => category.items ?? [])
    .find((item: { available: boolean }) => item.available);

  const problems = watch(page);
  await page.goto(`/menu?item=${dish.id}`);
  const sheet = page.getByRole("dialog", { name: dish.name });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await page.goto("/cart");
  await expect(page.getByText("Subtotal")).toBeVisible();
  await page.getByRole("link", { name: "Go to checkout" }).click();

  // The backend's own quote for this order.
  const quoted = page.waitForResponse(
    (response) =>
      response.url().includes("/order-quotes") &&
      response.request().postDataJSON().paymentMethod === "CASH_ON_PICKUP",
  );
  await page.getByRole("radio", { name: "Pay at pickup" }).check();
  const quote = await (await quoted).json();
  const money = (amount: string) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: quote.currency,
    }).format(Number(amount));
  // The total is on the page twice, once for each screen size, and one is
  // hidden: read the one the guest sees.
  await expect(page.getByTestId("total").filter({ visible: true })).toHaveText(
    money(quote.total),
  );
  await checkPage(page, "checkout-live");

  const guest = `E2E ${test.info().project.name} ${Date.now()}`;
  await page.getByLabel("Full name").fill(guest);
  await page
    .getByLabel("Email", { exact: true })
    .fill("e2e-guest@example.test");
  await page.getByLabel("Mobile number").fill("+12175550142");
  const placing = page.waitForResponse(
    (response) =>
      response.url().endsWith("/orders") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: /Place pickup order/ }).click();
  const response = await placing;
  expect(response.status(), await response.text()).toBe(201);
  const order = await response.json();
  undo.push(() => cancelOrder(request, order.id));

  // The placed order's total is the quoted one, and no warning says otherwise.
  expect(order.totals.total).toBe(quote.total);
  // A cash order goes straight to its own page, read from the backend.
  await expect(page).toHaveURL(/\/orders\/lookup\?token=/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /Your order is confirmed|We have your order/,
  );
  await expect(
    page.getByText(`Order #${order.orderNumber}`).first(),
  ).toBeVisible();
  await expect(page.getByText(guest)).toHaveCount(0);
  await checkPage(page, "track-live");
  if (boardsDir()) await besideBoard(browser, page, "ThemeHimalTrack", "track");
  await expect(page.getByText(/total changed/)).toHaveCount(0);
  await expect(page.getByText(money(order.totals.total)).first()).toBeVisible();
  expect(problems).toEqual([]);
});

test("a promo code goes with its order, and the next order starts without it", async ({
  page,
  request,
}) => {
  const [location] = (await (await request.get("/api/v1/locations")).json())
    .content;
  const cashWas = await setCashOnPickup(request, location.id, true);
  undo.push(() => setCashOnPickup(request, location.id, cashWas));
  undo.push(await openAllDay(request, location.id));
  const code = `E2E${Date.now().toString(36).toUpperCase()}`;
  const made = await request.post("/api/v1/coupons", {
    headers: await asOwner(request),
    data: {
      code,
      type: "PERCENTAGE",
      percentOff: "10",
      validFrom: new Date(Date.now() - 60_000).toISOString(),
    },
  });
  expect(made.status(), await made.text()).toBe(201);
  const coupon = `/api/v1/coupons/${(await made.json()).id}`;
  undo.push(async () => {
    const headers = await asOwner(request);
    const now = await request.get(coupon, { headers });
    const archived = await request.post(`${coupon}/archive`, {
      headers: { ...headers, "If-Match": now.headers().etag ?? "" },
    });
    expect(archived.status(), await archived.text()).toBe(200);
  });
  const menu = await (
    await request.get(`/api/v1/locations/${location.id}/menu`)
  ).json();
  const dish = menu.categories
    .flatMap((category: { items?: object[] }) => category.items ?? [])
    .find((item: { available: boolean }) => item.available);

  const problems = watch(page);
  const form = page.getByRole("form", { name: "Checkout" });
  const field = page.getByRole("textbox", { name: "Promo code" });
  const applied = form.getByText(`${code} applied`);
  const total = page.getByTestId("total").filter({ visible: true });
  /** A dish to checkout, and the page's own price for it. */
  const toCheckout = async () => {
    await page.goto(`/menu?item=${dish.id}`);
    const sheet = page.getByRole("dialog", { name: dish.name });
    await sheet.getByRole("button", { name: /Add to order/ }).click();
    await expect(sheet).toBeHidden();
    await page.goto("/checkout");
    await page.getByRole("radio", { name: "Pay at pickup" }).check();
    await expect(total).toHaveText(/\$\d/);
  };
  const place = async () => {
    await page.getByLabel("Full name").fill(`E2E promo ${Date.now()}`);
    await page
      .getByLabel("Email", { exact: true })
      .fill("e2e-guest@example.test");
    await page.getByLabel("Mobile number").fill("+12175550142");
    const placing = page.waitForResponse(
      (response) =>
        response.url().endsWith("/orders") &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: /Place pickup order/ }).click();
    const response = await placing;
    expect(response.status(), await response.text()).toBe(201);
    const order = await response.json();
    undo.push(() => cancelOrder(request, order.id));
    await expect(page).toHaveURL(/\/orders\/lookup\?token=/);
    return { order, sent: response.request().postDataJSON() };
  };

  await toCheckout();
  await expect(applied).toHaveCount(0);
  await field.fill(code);
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(applied).toBeVisible();
  await checkPage(page, "promo-live-first");
  const first = await place();
  expect(first.sent.couponCode).toBe(code);

  await toCheckout();
  await expect(field).toHaveValue("");
  await expect(applied).toHaveCount(0);
  await checkPage(page, "promo-live-second");
  const second = await place();
  expect(second.sent).not.toHaveProperty("couponCode");
  expect(Number(second.order.totals.total)).toBeGreaterThan(
    Number(first.order.totals.total),
  );
  expect(problems).toEqual([]);
});

test("the backend answers the two questions checkout asks before pricing", async ({
  request,
}) => {
  const [location] = (await (await request.get("/api/v1/locations")).json())
    .content;
  // The times a later order can be for. Reading them changes nothing.
  const times = await request.get(
    `/api/v1/locations/${location.id}/order-times?fulfillment=PICKUP`,
  );
  expect(times.status(), await times.text()).toBe(200);
  expect(Array.isArray((await times.json()).times)).toBe(true);
  // Whether an address can be delivered to. It saves nothing either.
  const check = await request.post(
    `/api/v1/locations/${location.id}/delivery-check`,
    {
      headers: { "X-XSRF-TOKEN": await csrfToken(request) },
      data: {
        address: {
          line1: "1 Main Street",
          city: "Springfield",
          region: "IL",
          postalCode: "62701",
          countryCode: "US",
        },
      },
    },
  );
  expect(check.status(), await check.text()).toBe(200);
  expect(typeof (await check.json()).deliverable).toBe("boolean");
});
