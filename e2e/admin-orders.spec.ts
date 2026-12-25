import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

const signIn = async (page: Page, role = "staff") => {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
};

/** The rows a person sees: table rows on a wide screen, list items on a phone. */
const rows = (page: Page) =>
  page.locator("[data-order]").filter({ visible: true });
const row = (page: Page, number: string) =>
  rows(page).filter({ hasText: `#${number}` });

test("the kitchen sees every open order in one list, new ones first", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner");
  // New first (the longest wait first among them), then the longest wait.
  await expect(rows(page)).toHaveCount(5);
  expect(
    (await rows(page).allTextContents()).map(
      (text) => /#(A-\d+)/.exec(text)?.[1],
    ),
  ).toEqual(["A-102", "A-105", "A-101", "A-106", "A-104"]);
  // Finished orders and a status this build does not know are not listed.
  await expect(row(page, "A-107")).toHaveCount(0);
  await expect(row(page, "A-103")).toHaveCount(0);

  const asha = row(page, "A-102");
  await expect(asha).toContainText("Asha");
  await expect(asha).toContainText("Pickup");
  await expect(asha).toContainText("2 min ago");
  await expect(asha).toContainText("2 × Chicken momo · Steamed");
  await expect(asha).toContainText("Note: No peanuts, please");
  await expect(asha).toContainText("$12.50");
  await expect(asha).toContainText("New");
  await expect(
    page.getByRole("button", { name: /Accept|Decline/ }),
  ).toHaveCount(0);
  // An unpaid online order can only wait, and says why.
  const unpaid = row(page, "A-105");
  await expect(unpaid.getByRole("button")).toHaveCount(0);
  await expect(unpaid).toContainText("Waiting for the card payment");

  await expect(page.getByText("5 open orders")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await checkPage(page, "admin-orders");
  expect(problems).toEqual([]);
});

test("one button moves an order along, step by step", async ({ page }) => {
  await signIn(page);
  // Staff work at Downtown: only its orders are theirs to see.
  await expect(rows(page)).toHaveCount(2);
  await expect(row(page, "A-102")).toHaveCount(0);
  await expect(row(page, "A-104")).toHaveCount(0);

  const zoe = row(page, "A-101");
  await zoe.getByRole("button", { name: /Mark ready/ }).click();
  await expect(zoe).toContainText("Ready");
  await zoe.getByRole("button", { name: /Picked up/ }).click();
  // A finished order leaves the open list.
  await expect(zoe).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
});

test("the filters narrow the list and stay in the address", async ({
  page,
}) => {
  await signIn(page, "owner");
  await page
    .getByRole("group", { name: "Which orders to list" })
    .locator("label")
    .filter({ hasText: "Preparing" })
    .click();
  await expect(page).toHaveURL(/show=preparing/);
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, "A-101")).toBeVisible();
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await page
    .getByRole("group", { name: "Which orders to list" })
    .locator("label")
    .filter({ hasText: "Out for delivery" })
    .click();
  await expect(row(page, "A-106")).toBeVisible();
  await page
    .getByRole("group", { name: "Which orders to list" })
    .locator("label")
    .filter({ hasText: "All open" })
    .click();
  await expect(rows(page)).toHaveCount(5);
});

test("a new order arrives by itself", async ({ page, request }) => {
  await signIn(page, "owner");
  await expect(rows(page)).toHaveCount(5);
  // Hands off the list, so nothing holds the rows in place.
  await page.mouse.move(2, 2);
  await request.post("http://localhost:4010/test/new-order");
  await expect(rows(page)).toHaveCount(6, { timeout: 12_000 });
  await expect(rows(page).filter({ hasText: "Priya" })).toContainText("New");
  await expect(page.getByText("6 open orders")).toBeVisible();
});

test("the list does not move under a finger", async ({ page, request }) => {
  await signIn(page, "owner");
  await expect(rows(page)).toHaveCount(5);
  const first = rows(page).first();
  const before = await first.textContent();
  // A finger rests on the list while a new order comes in.
  const box = await first.boundingBox();
  if (!box) throw new Error("no row");
  const keepTouching = async (times: number) => {
    for (let i = 0; i < times; i++) {
      await page.mouse.move(box.x + 20 + (i % 2), box.y + 10);
      await page.waitForTimeout(500);
    }
  };
  await keepTouching(1);
  await request.post("http://localhost:4010/test/new-order");
  await keepTouching(14);
  await expect(
    page.getByText("1 new order will show in a moment."),
  ).toBeVisible();
  await expect(rows(page)).toHaveCount(5);
  expect(await rows(page).first().textContent()).toBe(before);
  // Hands off: the new order takes its place.
  await page.mouse.move(2, 2);
  await expect(rows(page)).toHaveCount(6, { timeout: 12_000 });
});

test("two people press at once: the second sees the new status, not an error", async ({
  page,
  browser,
}) => {
  await signIn(page, "owner");
  const other = await browser.newContext();
  const second = await other.newPage();
  await signIn(second, "manager");

  await row(page, "A-102")
    .getByRole("button", { name: /Start preparing/ })
    .click();
  await expect(row(page, "A-102")).toContainText("Preparing");
  // The second person still sees "Start preparing" and presses it.
  const stale = row(second, "A-102").getByRole("button", {
    name: /Start preparing/,
  });
  if (await stale.isVisible()) await stale.click();
  await expect(row(second, "A-102")).toContainText("Preparing");
  await expect(second.getByRole("alert").filter({ hasText: /./ })).toHaveCount(
    0,
  );
  await expect(
    row(second, "A-102").getByRole("button", { name: /Mark ready/ }),
  ).toBeVisible();
  await other.close();
});

test("it says when it has lost the connection, and catches up", async ({
  page,
  context,
}) => {
  await signIn(page, "owner");
  await expect(rows(page)).toHaveCount(5);
  await context.setOffline(true);
  await expect(page.getByText("Connection lost")).toBeVisible({
    timeout: 15_000,
  });
  // What was on screen stays there.
  await expect(rows(page)).toHaveCount(5);
  await context.setOffline(false);
  await expect(page.getByText("Connection lost")).toBeHidden({
    timeout: 15_000,
  });
});
