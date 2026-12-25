import { expect, test } from "@playwright/test";
import { besideBoard, boardsDir } from "../boards";
import { checkPage, watch } from "../check-page";
import { cancelOrder, openAllDay, setCashOnPickup } from "./backend";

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
  await expect(page.getByTestId("total")).toHaveText(money(quote.total));
  await checkPage(page, "checkout-live");

  const guest = `E2E ${test.info().project.name} ${Date.now()}`;
  await page.getByLabel("Name").fill(guest);
  await page.getByLabel("Email").fill("e2e-guest@example.test");
  await page.getByLabel("Phone").fill("+12175550142");
  const placing = page.waitForResponse(
    (response) =>
      response.url().endsWith("/orders") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: /Place order/ }).click();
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
