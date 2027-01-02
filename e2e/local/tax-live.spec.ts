import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "../check-page";
import {
  accounts,
  asOwner,
  cancelOrder,
  openAllDay,
  password,
  pressSignIn,
  setCashOnPickup,
  setTaxRate,
} from "./backend";

// Where the local backend's emails are caught (Mailpit in its docker compose).
const mail = process.env.E2E_MAIL_ORIGIN ?? "http://localhost:8025";

let undo: (() => Promise<unknown>)[] = [];
test.afterEach(async () => {
  for (const step of undo.reverse()) await step();
  undo = [];
});

const cents = (amount: string) => Math.round(Number(amount) * 100);

/** Puts one dish in the cart and places a pickup order paid at the counter. */
async function order(page: Page, dish: { id: string; name: string }) {
  await page.goto(`/menu?item=${dish.id}`);
  const sheet = page.getByRole("dialog", { name: dish.name });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await page.goto("/cart");
  await page.getByRole("link", { name: "Go to checkout" }).click();
  const quoted = page.waitForResponse(
    (response) =>
      response.url().includes("/order-quotes") &&
      response.request().postDataJSON().paymentMethod === "CASH_ON_PICKUP",
  );
  await page.getByRole("radio", { name: "Pay at pickup" }).check();
  const quote = await (await quoted).json();
  // The guest sees the tax before ordering.
  await expect(
    page
      .getByRole("term")
      .filter({ hasText: /^Tax$/, visible: true })
      .locator("xpath=following-sibling::dd[1]"),
  ).toHaveText(`$${quote.tax}`);
  await page.getByLabel("Full name").fill("Tax test");
  await page.getByLabel("Email", { exact: true }).fill("e2e-tax@example.test");
  await page.getByLabel("Mobile number").fill("+12175550142");
  const placing = page.waitForResponse(
    (response) =>
      response.url().endsWith("/orders") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: /Place pickup order/ }).click();
  const response = await placing;
  expect(response.status(), await response.text()).toBe(201);
  await expect(page).toHaveURL(/\/orders\/lookup\?token=/);
  return { quote, placed: await response.json() };
}

test("the rate an owner sets is on the next order's checkout, email, order page and report", async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(240_000);
  const [location] = (await (await request.get("/api/v1/locations")).json())
    .content;
  const rateWas = await setTaxRate(request, location.id, "0");
  undo.push(() => setTaxRate(request, location.id, rateWas));
  const cashWas = await setCashOnPickup(request, location.id, true);
  undo.push(() => setCashOnPickup(request, location.id, cashWas));
  undo.push(await openAllDay(request, location.id));
  const menu = await (
    await request.get(`/api/v1/locations/${location.id}/menu`)
  ).json();
  const dish = menu.categories
    .flatMap((category: { items?: object[] }) => category.items ?? [])
    .find((item: { available: boolean }) => item.available);
  const taxReported = async () => {
    const report = await request.get(
      `/api/v1/orders/analytics/summary?locationId=${location.id}`,
      { headers: await asOwner(request) },
    );
    expect(report.status(), await report.text()).toBe(200);
    return cents((await report.json()).currencies[0].totals.tax);
  };

  // At a new location's rate of 0, an order has no tax.
  const guest = await (await browser.newContext()).newPage();
  const before = await order(guest, dish);
  undo.push(() => cancelOrder(request, before.placed.id));
  expect(cents(before.placed.totals.tax)).toBe(0);
  const reported = await taxReported();

  // The owner is told, and sets the rate.
  const problems = watch(page);
  const settings = `/admin/settings?location=${location.id}&tab=fees`;
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.owner);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  await page.goto(settings);
  const warning = page.getByText("Guests are charged no sales tax");
  await expect(warning).toBeVisible();
  await checkPage(page, "tax-live-none");
  await page.getByLabel("Sales tax rate (%)").fill("8.875");
  await page.getByRole("button", { name: "Save tax rate" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  await expect(warning).toHaveCount(0);
  await checkPage(page, "tax-live-saved");

  // The next order is charged it, rounded once to the cent.
  const { quote, placed } = await order(guest, dish);
  undo.push(() => cancelOrder(request, placed.id));
  const tax = Math.round((cents(quote.subtotal) * 8875) / 100_000);
  expect(tax).toBeGreaterThan(0);
  expect(cents(quote.tax)).toBe(tax);
  expect(placed.totals.tax).toBe(quote.tax);
  expect(cents(placed.totals.total)).toBe(
    cents(before.placed.totals.total) + tax,
  );
  await expect(guest.getByText(`$${quote.tax}`).first()).toBeVisible();
  await checkPage(guest, "tax-live-order");

  // So does the guest's email.
  await expect(async () => {
    const found = await request.get(
      `${mail}/api/v1/search?query=${encodeURIComponent(`"${placed.orderNumber}"`)}`,
    );
    const { messages } = await found.json();
    const texts = await Promise.all(
      messages.map(async ({ ID }: { ID: string }) => {
        const message = await request.get(`${mail}/api/v1/message/${ID}`);
        return (await message.json()).Text as string;
      }),
    );
    expect(texts.join("\n")).toMatch(
      new RegExp(`Tax:?\\s+\\$${quote.tax.replace(".", "\\.")}`),
    );
  }).toPass({ timeout: 60_000 });

  // The restaurant sees it on the order and in the report.
  await page.goto(`/admin/orders/${placed.id}`);
  await expect(
    page
      .getByRole("term")
      .filter({ hasText: /^Tax$/ })
      .locator("xpath=following-sibling::dd[1]"),
  ).toHaveText(`$${quote.tax}`);
  expect(await taxReported()).toBe(reported + tax);
  await page.goto(`/admin/reports?location=${location.id}`);
  await expect(
    page.getByLabel("Totals").getByText("Sales tax", { exact: true }),
  ).toBeVisible();
  await checkPage(page, "tax-live-report");

  // An order already placed keeps what it was charged.
  const old = await request.get(`/api/v1/orders/${before.placed.id}`, {
    headers: await asOwner(request),
  });
  expect(cents((await old.json()).totals.tax)).toBe(0);
  expect(problems).toEqual([]);
});
