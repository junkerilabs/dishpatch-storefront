import { expect, type Page, test } from "@playwright/test";
import { dayAhead, dayButton, pickDay } from "./calendar";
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
    page.getByText("Scheduled for later").filter({ visible: true }),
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
    page.getByRole("main").getByText(/^For tomorrow at/),
  ).toBeVisible();
  await checkPage(page, "admin-order-scheduled");

  // The kitchen's view goes by when to start.
  await page.goto("/admin/orders/kitchen");
  const kitchen = page.getByRole("list", { name: "Active orders" });
  const last = kitchen.locator("[data-order]").last();
  await expect(last).toContainText("Priya");
  await expect(last).toContainText(forTomorrow);
  await expect(kitchen.getByText("Scheduled for later")).toHaveCount(1);
  expect(problems).toEqual([]);
});

test("staff move an order for later to another time, until the kitchen starts it", async ({
  page,
  request,
}) => {
  const problems = watch(page);
  // For half past five tomorrow in Chicago, one of the two times offered.
  const tomorrow = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
  }).format(Date.now() + 24 * 3600_000);
  await request.post(`${mock}/test/new-order`, {
    data: {
      requestedTime: `${tomorrow}T23:30:00Z`,
      kitchenAt: `${tomorrow}T23:10:00Z`,
      downtown: true,
    },
  });
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill("staff@demo.example");
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await rows(page).last().getByRole("link").first().click();
  // The list says the same words, so wait for the order's own page.
  await expect(
    page.getByRole("heading", { level: 1, name: /^Order #/ }),
  ).toBeVisible();
  const said = page.getByRole("main").getByText(/^For tomorrow at/);
  await expect(said).toContainText(/tomorrow at [56]:30\s?PM/);

  await page.getByRole("button", { name: "Change time" }).click();
  const dialog = page.getByRole("dialog", { name: /^Change time for order #/ });
  await expect(dialog).toContainText(
    "The guest gets an email with the new time.",
  );
  await expect(dialog).toContainText(
    "If the kitchen ticket already printed, reprint it.",
  );
  const confirm = dialog.getByRole("button", { name: "Change time" });
  const times = dialog
    .getByRole("group", { name: "Time", exact: true })
    .getByRole("button");
  await expect(dayButton(dialog, tomorrow)).toHaveAccessibleName(/selected/);
  await expect(times).toHaveCount(2);
  await expect(times.first()).toBeDisabled();
  await expect(confirm).toBeDisabled();
  // Another day is offered, and then this one again.
  if (tomorrow.endsWith("-01"))
    await dialog
      .getByRole("button", { name: "Go to the Previous Month" })
      .click();
  await dayButton(dialog, dayAhead(0)).click();
  await expect(times.first()).toBeEnabled();
  await pickDay(dialog, tomorrow);
  await expect(times.first()).toHaveAccessibleName(/ now$/);
  await times.nth(1).click();
  await expect(confirm).toBeEnabled();
  await checkPage(page, "admin-order-change-time", false);
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/^Time changed to tomorrow/)).toBeVisible();
  await expect(said).toContainText(/tomorrow at [67]:00\s?PM/);
  await checkPage(page, "admin-order-time-changed");

  // Once the kitchen starts it, its time stands.
  await page.getByRole("button", { name: "Mark as in progress" }).click();
  await expect(
    page.getByRole("button", { name: "Mark as ready" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Change time" })).toHaveCount(
    0,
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
  await page.getByLabel("Email", { exact: true }).fill("asha@example.test");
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
