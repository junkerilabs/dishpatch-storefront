import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

const hoursAhead = (hours: number) =>
  new Date(Date.now() + hours * 3600_000).toISOString();
const rows = (page: Page) =>
  page.locator("[data-order]").filter({ visible: true });
const forTomorrow = /For tomorrow at \d+:\d\d [AP]M/;

test("staff see that an order is for tomorrow: on the list, in the kitchen and on its page", async ({
  page,
  request,
}) => {
  const problems = watch(page);
  // Placed now, for tomorrow; the kitchen should start it half an hour before.
  await request.post(`${mock}/test/new-order`, {
    data: { requestedTime: hoursAhead(24), kitchenAt: hoursAhead(23.5) },
  });
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill("owner@demo.example");
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();

  // The list: last, under its own heading, with the day and time.
  const later = rows(page).last();
  await expect(later).toContainText("Priya");
  await expect(later).toContainText(forTomorrow);
  await expect(
    page.getByText("For later · not to start yet").filter({ visible: true }),
  ).toHaveCount(1);
  // An order for now says nothing of the kind.
  await expect(rows(page).first()).not.toContainText(/For (today|tomorrow)/);
  await checkPage(page, "admin-orders-scheduled");

  // The order's own page.
  await later.getByRole("link").first().click();
  await expect(
    page.getByRole("heading", { level: 1, name: /^Order #/ }),
  ).toBeVisible();
  await expect(page.getByText("Scheduled order")).toBeVisible();
  await expect(
    page.getByText(/The guest asked for this order for tomorrow at/),
  ).toBeVisible();
  await checkPage(page, "admin-order-scheduled");

  // The kitchen's view goes by when to start.
  await page.goto("/admin/orders/kitchen");
  const kitchen = page.getByRole("list", { name: "Open orders" });
  const last = kitchen.locator("[data-order]").last();
  await expect(last).toContainText("Priya");
  await expect(last).toContainText(forTomorrow);
  await expect(kitchen.getByText("For later · not to start yet")).toHaveCount(
    1,
  );
  expect(problems).toEqual([]);
});

test("a guest's tracking page says when their order is for", async ({
  page,
}) => {
  await page.goto("/menu");
  await page.getByRole("link", { name: "Add Chicken momo" }).click();
  const sheet = page.getByRole("dialog", { name: "Chicken momo" });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill("Asha Rai");
  await page.getByLabel("Email").fill("asha@example.test");
  await page.getByLabel("Mobile number").fill("+12175550123");
  await page.getByRole("button", { name: /Place pickup order/ }).click();
  await expect(page).toHaveURL(/\/orders\/lookup\?token=link-200$/);
  // An order for as soon as possible says nothing about a time.
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("[data-asked-for]")).toHaveCount(0);

  const set = await page.request.post(`${mock}/test/guest-order-time`, {
    data: { requestedTime: hoursAhead(24) },
  });
  expect(set.status()).toBe(204);
  await page.reload();
  await expect(page.locator("[data-asked-for]")).toHaveText(
    /^Scheduled for pickup tomorrow at \d+:\d\d [AP]M\.$/,
  );
  await checkPage(page, "track-scheduled");
});
