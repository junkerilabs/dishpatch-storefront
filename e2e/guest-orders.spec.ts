import { expect, test } from "@playwright/test";
import { besideBoard, boardsDir } from "./boards";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

test("a regular finds a past order and orders it again", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await page.goto("/sign-in?next=/account/orders");
  const signIn = page.getByRole("form", { name: "Sign in" });
  await signIn.getByLabel("Email").fill("customer@demo.example");
  await signIn.getByLabel("Password", { exact: true }).fill("right");
  await signIn.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Your orders" }),
  ).toBeVisible();

  // The one on its way, with its dishes, links to its tracking page.
  const open = page.getByRole("region", { name: "Order 1042 in progress" });
  await expect(open).toContainText("Your order is in the kitchen");
  await expect(open).toContainText("2 × Chicken momo");
  await expect(open).toContainText("$38.34");
  await expect(
    open.getByRole("link", { name: "Track this order" }),
  ).toHaveAttribute("href", /\/orders\/lookup\?order=/);

  // Past orders, each with its dishes.
  const past = page.getByRole("region", { name: "Past orders" });
  const rows = past.locator("[data-order]");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Tuesday, March 10");
  await expect(rows.nth(0)).toContainText("1 × Chicken momo · 1 × Thali plate");
  await expect(rows.nth(0)).toContainText("Pickup · Downtown · #1017");
  await expect(rows.nth(0)).toContainText("#1017 · $30.24");
  await checkPage(page, "guest-orders");
  if (boardsDir())
    await besideBoard(browser, page, "ThemeHimalOrders", "orders");

  // Older ones come when asked for.
  await past.getByRole("button", { name: "Show older orders" }).click();
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(2)).toContainText("Cancelled");
  await expect(
    past.getByRole("button", { name: "Show older orders" }),
  ).toHaveCount(0);

  // Ordering again: what cannot be had today is named.
  await past.getByRole("button", { name: "Order again order 0984" }).click();
  const left = rows.nth(1).getByRole("status");
  await expect(left).toContainText("Added to your order, except:");
  await expect(left).toContainText("Thukpa: sold out today");
  await expect(left).toContainText("Jhol momo: no longer on the menu");

  // The other order goes in whole, choices included, at today's prices.
  await past.getByRole("button", { name: "Order again order 1017" }).click();
  await expect(rows.nth(0).getByRole("status")).toHaveText(
    /Added to your order\.\s*See your order/,
  );
  await rows.nth(0).getByRole("link", { name: "See your order" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  // The page left behind stays in the document, hidden.
  const seen = (text: string | RegExp) =>
    page.getByText(text).filter({ visible: true }).first();
  await expect(seen("Thali plate")).toBeVisible();
  await expect(seen(/Paneer/)).toBeVisible();
  await expect(seen("Chicken momo")).toBeVisible();

  // The receipt can be printed.
  await page.goto("/account/orders");
  await page.getByRole("link", { name: "Receipt for order 1017" }).click();
  await expect(page).toHaveURL(/\/orders\/lookup\?order=/);
  await expect(
    page.getByRole("button", { name: "Print receipt" }),
  ).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("banner")).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Print receipt" }),
  ).toBeHidden();
  await expect(page.getByText("Total", { exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});
