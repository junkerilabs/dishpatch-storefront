import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

const signIn = async (page: Page, role = "owner") => {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
};
const open = async (page: Page, number: string) => {
  await page
    .locator("[data-order]")
    .filter({ visible: true, hasText: `#${number}` })
    .getByRole("link", { name: `#${number}` })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: `Order #${number}` }),
  ).toBeVisible();
};
const card = (page: Page, name: string) => page.getByRole("region", { name });

test("one page answers every question about an order", async ({ page }) => {
  const problems = watch(page);
  await signIn(page);
  await open(page, "A-102");
  await expect(card(page, "Items")).toContainText("2 × Chicken momo");
  await expect(card(page, "Items")).toContainText("Steamed");
  await expect(card(page, "Items")).toContainText("Note: No peanuts, please");
  await expect(card(page, "Items")).toContainText("$12.50");
  await expect(card(page, "Guest")).toContainText("Asha");
  await expect(card(page, "Payment")).toContainText("Paid");
  await expect(card(page, "History")).toContainText("Placed by the guest");
  await expect(card(page, "Printing")).toContainText(
    "Nothing was printed for this order.",
  );
  // The backend returns none of these, so the page shows none.
  await expect(
    page.getByText(/ending \d{4}|Resend receipt|orders so far/i),
  ).toHaveCount(0);
  await checkPage(page, "admin-order");

  // The next step, and the history says who did it.
  await card(page, "Next step")
    .getByRole("button", { name: "Start preparing" })
    .click();
  await expect(page.getByText("Preparing").first()).toBeVisible();
  await expect(card(page, "History")).toContainText(
    "Confirmed → Preparing · by you",
  );
  await expect(
    card(page, "Next step").getByRole("button", { name: "Mark ready" }),
  ).toBeVisible();
  expect(problems).toEqual([]);
});

test("cancelling says what happens to the money, and needs a reason", async ({
  page,
}) => {
  await signIn(page);
  await open(page, "A-102");
  await page.getByRole("button", { name: "Cancel order" }).click();
  const dialog = page.getByRole("dialog", { name: "Cancel order #A-102?" });
  await expect(dialog).toContainText(
    "The guest paid online. What is left of $12.50 goes back to their card by itself.",
  );
  const confirm = dialog.getByRole("button", { name: "Cancel order" });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Reason").fill("Out of momo");
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(card(page, "History")).toContainText(
    "Confirmed → Cancelled · by you",
  );
  await expect(card(page, "History")).toContainText("Reason: Out of momo");
  // A cancelled order cannot be cancelled again, and the page says why.
  await expect(page.getByRole("button", { name: "Cancel order" })).toHaveCount(
    0,
  );
  await expect(card(page, "Next step")).toContainText(
    "This order is already cancelled.",
  );
  // It has left the open list.
  await page.getByRole("link", { name: "← All orders" }).click();
  // Hands off the list, so nothing holds its rows in place.
  await page.mouse.move(2, 2);
  await expect(
    // Only what is on screen: the page left behind is kept, hidden.
    page.locator("[data-order]").filter({ visible: true, hasText: "#A-102" }),
  ).toHaveCount(0, { timeout: 12_000 });
  await expect(page.getByText("4 open orders")).toBeVisible();
});

test("an unpaid order says the payment is closed, a cash order that nothing is refunded", async ({
  page,
}) => {
  await signIn(page);
  await open(page, "A-105");
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "The guest has not paid yet. The card payment is closed, so it can no longer be made.",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await page.getByRole("link", { name: "← All orders" }).click();
  await open(page, "A-104");
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "Nothing was paid online, so there is nothing to refund.",
  );
});

test("printing again shows how the last print ended", async ({ page }) => {
  await signIn(page);
  await open(page, "A-101");
  const printing = card(page, "Printing");
  await printing.getByRole("button", { name: "Print ticket again" }).click();
  await expect(printing).toContainText("Last print: Kitchen ticket");
  await expect(printing).toContainText("Printed");
  await printing.getByRole("button", { name: "Print receipt again" }).click();
  await expect(printing).toContainText("Last print: Receipt");
  await expect(printing).toContainText("The printer did not answer in time");
});

test("an order at another location, or no order at all, reads as not found", async ({
  page,
}) => {
  await signIn(page, "staff");
  // A-102 is at Riverside, where this person does not work.
  await page.goto("/admin/orders/00000000-0000-4000-8000-000000000101");
  await expect(page.getByText("Order not found")).toBeVisible();
  await page.goto("/admin/orders/not-an-order");
  await expect(page.getByText("Order not found")).toBeVisible();
});
