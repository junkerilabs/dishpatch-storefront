import { expect, type Page, test } from "@playwright/test";
import { signOut } from "./admin";
import { besideBoard, boardsDir } from "./boards";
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

test("a signed-in customer's order shows staff the name, phone and email", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await signIn(page);
  // On the list, by name, like a guest beside it.
  const row = (number: string) =>
    page
      .locator("[data-order]")
      .filter({ visible: true, hasText: `#${number}` });
  await expect(row("A-101")).toContainText("Zoe Lama");
  await expect(row("A-102")).toContainText("Asha");
  await open(page, "A-101");
  const guest = card(page, "Guest");
  await expect(guest).toContainText("Zoe Lama");
  await expect(guest.getByRole("link", { name: "+12175550188" })).toBeVisible();
  await expect(
    guest.getByRole("link", { name: "zoe@example.test" }),
  ).toHaveAttribute("href", "mailto:zoe@example.test");
  await expect(guest).toContainText("Signed in when ordering");
  await expect(guest).not.toContainText("A signed-in customer");
  await checkPage(page, "admin-order-signed-in-customer");
  if (boardsDir())
    await besideBoard(browser, page, "AdminOrder", "admin-order-signed-in");

  // The kitchen's tablet names them too.
  await page.goto("/admin/orders/kitchen");
  await expect(
    page.getByRole("list", { name: "Open orders" }).getByText("Zoe Lama"),
  ).toBeVisible();
  expect(problems).toEqual([]);
});

test("an order from the restaurant's app says so, on the list and its page", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page);
  const row = (number: string) =>
    page
      .locator("[data-order]")
      .filter({ visible: true, hasText: `#${number}` });
  await expect(row("A-106")).toContainText("From the app");
  await expect(row("A-102")).not.toContainText("From the");
  await checkPage(page, "admin-orders-from-the-app");
  await open(page, "A-106");
  await expect(
    page.getByText(/^Delivery · From the app · placed/),
  ).toBeVisible();
  await expect(card(page, "History")).toContainText(
    "Placed by the guest in the app",
  );
  await checkPage(page, "admin-order-from-the-app");

  await page.goto("/admin/orders/kitchen");
  await expect(row("A-106")).toContainText("Delivery · From the app");
  expect(problems).toEqual([]);
});

test("one page answers every question about an order", async ({ page }) => {
  const problems = watch(page);
  await signIn(page);
  await open(page, "A-102");
  await expect(card(page, "Items")).toContainText("2 × Chicken momo");
  await expect(card(page, "Items")).toContainText("Steamed");
  await expect(card(page, "Items")).toContainText("Note: No peanuts, please");
  await expect(card(page, "Items")).toContainText("$12.50");
  // A guest's order shows the guest as before.
  await expect(card(page, "Guest")).toContainText("Asha");
  await expect(card(page, "Guest")).toContainText("+12175550123");
  await expect(card(page, "Guest")).toContainText("guest@example.test");
  await expect(card(page, "Guest")).not.toContainText("Signed in");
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
  await expect(page.getByRole("button", { name: "Open 4" })).toBeVisible();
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

const refundCard = (page: Page) =>
  page.getByRole("region", { name: /^Refunds?$/ });
const startRefund = async (page: Page) => {
  await refundCard(page)
    .getByRole("button", { name: "Refund this order" })
    .click();
  await expect(page.getByRole("form", { name: "Refund" })).toBeVisible();
};

test("an owner refunds a whole order for the server's amount, once", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page);
  await open(page, "A-101");
  await expect(refundCard(page)).toContainText("No refunds on this order.");
  await expect(refundCard(page)).toContainText("Left to refund");
  await startRefund(page);
  const pay = refundCard(page).getByRole("button", { name: "Refund $12.50" });
  await expect(pay).toBeVisible();
  await expect(refundCard(page)).toContainText(
    "This pays the order back in full.",
  );
  await checkPage(page, "admin-order-refund");
  // A double tap is one refund.
  await pay.dblclick();
  await expect(refundCard(page)).toContainText(
    "The refund of $12.50 is on its way to the guest's card.",
  );
  const earlier = page.getByRole("list", { name: "Earlier refunds" });
  await expect(earlier.getByRole("listitem")).toHaveCount(1);
  await expect(earlier).toContainText("Whole order");
  await expect(earlier).toContainText("Reason: An item was missing");
  // The payment provider confirms it a moment later.
  await expect(earlier).toContainText("Refunded", { timeout: 12_000 });
  await expect(refundCard(page)).toContainText(
    "This order is refunded in full.",
  );
  await expect(
    refundCard(page).getByRole("button", { name: /Refund/ }),
  ).toHaveCount(0);
  await expect(card(page, "Payment")).toContainText("Refunded");
  expect(problems).toEqual([]);
});

test("chosen items are refunded with their tax, and cannot be picked twice", async ({
  page,
}) => {
  await signIn(page);
  await open(page, "A-101");
  await startRefund(page);
  const form = page.getByRole("form", { name: "Refund" });
  await form.getByRole("button", { name: "Chosen items" }).click();
  await expect(form).toContainText("Choose the items to refund.");
  // Three choices fit a phone without pushing the page sideways.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await form.getByRole("checkbox", { name: /Chicken momo/ }).check();
  // Both are picked at first: $9.00 and $0.80 of tax.
  await expect(form.getByTestId("refund-amount")).toHaveText("$9.80");
  await form.getByLabel(/How many of Chicken momo/).selectOption("1");
  await expect(form.getByTestId("refund-amount")).toHaveText("$4.90");
  await expect(form).toContainText("Tax on that");
  await expect(form).toContainText("The guest keeps the rest of the order.");
  await form.getByLabel("Reason").selectOption("Wrong item");
  await form.getByLabel(/Note for your records/).fill("Fried, not steamed");
  await checkPage(page, "admin-order-refund-items");
  await form.getByRole("button", { name: "Refund $4.90" }).click();

  await expect(
    page.getByRole("list", { name: "Earlier refunds" }),
  ).toContainText("Reason: Wrong item: Fried, not steamed");
  await expect(card(page, "Items")).toContainText("1 refunded");
  await expect(refundCard(page)).toContainText("$7.60");
  // One momo is left to refund, so there is nothing to choose a number from.
  await startRefund(page);
  await page
    .getByRole("form", { name: "Refund" })
    .getByRole("button", { name: "Chosen items" })
    .click();
  await expect(page.getByRole("form", { name: "Refund" })).toContainText(
    "1 already refunded, 1 left",
  );
  await page
    .getByRole("form", { name: "Refund" })
    .getByRole("checkbox", { name: /Chicken momo/ })
    .check();
  await expect(page.getByLabel(/How many of Chicken momo/)).toHaveCount(0);
  await expect(page.getByTestId("refund-amount")).toHaveText("$4.90");
});

test("another amount leaves the items as they are and shows what is left", async ({
  page,
}) => {
  await signIn(page);
  await open(page, "A-101");
  await startRefund(page);
  const form = page.getByRole("form", { name: "Refund" });
  await form.getByRole("button", { name: "Another amount" }).click();
  await form.getByLabel("Amount (USD)").fill("20");
  await expect(form).toContainText(
    "That is more than is left to refund on this order.",
  );
  await expect(form.getByRole("button", { name: "Refund" })).toBeDisabled();
  await form.getByLabel("Amount (USD)").fill("3");
  await form.getByRole("button", { name: "Refund $3.00" }).click();
  await expect(refundCard(page)).toContainText("$9.50");
  await expect(card(page, "Items")).not.toContainText("refunded");
  await expect(card(page, "Payment")).toContainText("Partly refunded");

  // A refund the bank turns down says so, with the reason.
  await startRefund(page);
  const again = page.getByRole("form", { name: "Refund" });
  await again.getByRole("button", { name: "Another amount" }).click();
  await again.getByLabel("Amount (USD)").fill("2");
  await again.getByLabel(/Note for your records/).fill("bank says no");
  await again.getByRole("button", { name: "Refund $2.00" }).click();
  await expect(refundCard(page)).toContainText(
    "The refund of $2.00 failed: The card's bank refused the refund",
  );
  await expect(
    page.getByRole("list", { name: "Earlier refunds" }),
  ).toContainText("It failed: The card's bank refused the refund");
  await expect(refundCard(page)).toContainText("$9.50");
});

test("a manager is told before trying that a large refund needs an owner", async ({
  page,
}) => {
  await signIn(page, "manager");
  await open(page, "A-101");
  await startRefund(page);
  const form = page.getByRole("form", { name: "Refund" });
  await expect(form).toContainText("This refund needs an owner");
  await expect(
    form.getByRole("button", { name: "Refund $12.50" }),
  ).toBeDisabled();
  // A smaller one is the manager's to make.
  await form.getByRole("button", { name: "Another amount" }).click();
  await form.getByLabel("Amount (USD)").fill("5");
  await expect(form).not.toContainText("This refund needs an owner");
  await form.getByRole("button", { name: "Refund $5.00" }).click();
  await expect(refundCard(page)).toContainText("is on its way");
});

test("an unpaid cash order has nothing to give back, and staff have no refunds", async ({
  page,
}) => {
  await signIn(page);
  await open(page, "A-104");
  await expect(refundCard(page)).toContainText("there is nothing to give back");
  await expect(
    refundCard(page).getByRole("button", { name: /Refund/ }),
  ).toHaveCount(0);
  await signOut(page);
  await signIn(page, "staff");
  await open(page, "A-101");
  await expect(card(page, "Items")).toBeVisible();
  await expect(refundCard(page)).toHaveCount(0);
});

test("cash that a till took goes back at the till, and no card is offered", async ({
  page,
}) => {
  const problems = watch(page);
  const till = async (back?: string) => {
    const done = await page.request.post(
      "http://localhost:4010/test/till-cash",
      { data: { orderNumber: "A-102", back } },
    );
    expect(done.status()).toBe(204);
  };
  await till();
  await signIn(page);
  await expect(
    page
      .locator("[data-order]")
      .filter({ visible: true, hasText: "#A-102" })
      .getByText("Paid in cash at the till"),
  ).toBeVisible();
  await open(page, "A-102");
  await expect(card(page, "Payment")).toContainText("Paid in cash at the till");
  await expect(card(page, "Next step")).toContainText(
    "It can be cancelled once a manager or an owner has given all of the cash back there.",
  );
  await expect(page.getByRole("button", { name: "Cancel order" })).toHaveCount(
    0,
  );
  await expect(refundCard(page)).toContainText(
    "gives the cash back at the till",
  );
  await expect(refundCard(page)).not.toContainText("Paid by card");
  await expect(
    refundCard(page).getByRole("button", { name: /Refund/ }),
  ).toHaveCount(0);
  await checkPage(page, "admin-order-till-cash");

  // Some of it went back at the till: it is on the list here.
  await till("4.50");
  await page.reload();
  await expect(refundCard(page)).toContainText("Left to refund$8.00");
  await expect(refundCard(page)).toContainText("Reason: An item was missing");
  await expect(page.getByRole("button", { name: "Cancel order" })).toHaveCount(
    0,
  );

  // All of it did: now the order can be cancelled.
  await till("12.50");
  await page.reload();
  await expect(refundCard(page)).toContainText("refunded in full");
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "This order is already refunded in full.",
  );
  expect(problems).toEqual([]);
});
