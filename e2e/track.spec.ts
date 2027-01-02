import { expect, type Page, test } from "@playwright/test";
import { besideBoard, hasBoard } from "./boards";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

async function placeCashOrder(page: Page) {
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
}
const moveTo = async (page: Page, status: string) => {
  const moved = await page.request.post(`${mock}/test/guest-order`, {
    data: { status },
  });
  expect(moved.status()).toBe(204);
};
const headline = (page: Page) => page.getByRole("heading", { level: 1 });
const step = (page: Page, name: string) =>
  page.getByRole("listitem").filter({ hasText: name });

test("a guest follows their order from the kitchen to the counter", async ({
  page,
}) => {
  const problems = watch(page);
  await placeCashOrder(page);
  // Accepted by itself: received and confirmed are one step.
  await expect(headline(page)).toHaveText("Your order is confirmed");
  await expect(step(page, "Order received and confirmed")).toHaveAttribute(
    "aria-current",
    "step",
  );
  await expect(page.getByText("1 × Chicken momo")).toBeVisible();
  await expect(page.getByText("Pay in cash when you collect it")).toBeVisible();
  await expect(
    page.getByText(/To change or cancel your order, call/),
  ).toBeVisible();
  // The backend has no map, arrival time or card number, so the page has none.
  await expect(page.getByText(/arriv|minutes away|ending \d{4}/i)).toHaveCount(
    0,
  );
  await checkPage(page, "track-order");

  // The page asks for changes by itself, and reads them out.
  await moveTo(page, "PREPARING");
  await expect(headline(page)).toHaveText("Your order is in the kitchen", {
    timeout: 12_000,
  });
  await expect(
    page.locator("[aria-live=polite]").filter({ has: headline(page) }),
  ).toHaveCount(1);
  await expect(step(page, "In the kitchen")).toHaveAttribute(
    "aria-current",
    "step",
  );

  // The kitchen skips a step: it reads as done.
  await moveTo(page, "PICKED_UP");
  await expect(headline(page)).toHaveText("Your order was picked up", {
    timeout: 12_000,
  });
  await expect(step(page, "Ready for pickup")).toContainText("done");
  await expect(page.getByText(/To change or cancel/)).toHaveCount(0);

  // At the last step the page stops asking.
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/orders/lookup/")) asked.push(request.url());
  });
  await page.waitForTimeout(6500);
  expect(asked).toEqual([]);
  expect(problems).toEqual([]);
});

test("a status added later shows Other, and a cancelled order says so", async ({
  page,
}) => {
  await placeCashOrder(page);
  await moveTo(page, "A_STATUS_ADDED_LATER");
  await expect(headline(page)).toHaveText("Other", { timeout: 12_000 });
  await expect(page.getByText("1 × Chicken momo")).toBeVisible();
  await moveTo(page, "CANCELLED");
  await expect(headline(page)).toHaveText("This order was cancelled", {
    timeout: 12_000,
  });
});

test("an order ready at the counter shows its number, and a cancelled one drops the footer", async ({
  page,
}) => {
  const problems = watch(page);
  await placeCashOrder(page);
  await expect(
    page.getByRole("heading", { name: "Where to collect" }),
  ).toBeVisible();
  // A guest is told where the link went, and offered an account.
  await expect(
    page.getByText(/We emailed a link to this page to asha@example\.test/),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Create an account" }),
  ).toHaveAttribute("href", "/register");
  // A live order keeps the site's footer.
  await expect(page.locator(".sf-foot-site")).toBeVisible();
  await expect(page.locator(".sf-foot-legal")).toBeHidden();

  await moveTo(page, "READY_FOR_PICKUP");
  await expect(headline(page)).toHaveText("Your order is ready", {
    timeout: 12_000,
  });
  // The word that changed is the one picked out.
  await expect(headline(page).locator("em")).toHaveText("ready");
  const counter = page.getByRole("region", { name: "Pickup details" });
  await expect(counter).toContainText("Give this number at the counter");
  await expect(counter).toContainText("#A-200");
  await expect(counter).toContainText("Asha Rai · 1 item");
  await checkPage(page, "track-order-ready");

  await moveTo(page, "CANCELLED");
  await expect(headline(page)).toHaveText("This order was cancelled", {
    timeout: 12_000,
  });
  await expect(counter).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Where to collect" }),
  ).toHaveCount(0);
  await expect(page.locator(".sf-foot-site")).toBeHidden();
  await expect(page.locator(".sf-foot-legal")).toBeVisible();
  expect(problems).toEqual([]);
});

const findForm = (page: Page) =>
  page.getByRole("form", { name: "Find your order" });
const find = async (page: Page, number: string, email: string) => {
  await findForm(page).getByLabel("Order number").fill(number);
  await findForm(page).getByLabel("Email").fill(email);
  await findForm(page).getByRole("button", { name: "Find my order" }).click();
};

test("a link that opens no order leads to the form that finds it", async ({
  page,
}) => {
  await page.goto("/orders/lookup?token=nope");
  await expect(
    page.getByText(
      "We could not find this order. The link may be old or mistyped.",
    ),
  ).toBeVisible();
  await expect(findForm(page)).toBeVisible();
  // A crafted address is no link at all, and asks the backend nothing.
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/")) asked.push(request.url());
  });
  await page.goto("/orders/lookup?token=..%2F..%2Fme");
  await expect(
    page.getByRole("heading", { level: 1, name: "Find your order" }),
  ).toBeVisible();
  expect(asked.filter((url) => /lookup|\/me/.test(url))).toEqual([]);
});

test("a guest finds their order by its number and email, and can pay or follow it", async ({
  page,
}) => {
  const problems = watch(page);
  await placeCashOrder(page);
  // Later, without the link: the page on its own, as the header's link or a
  // typed address opens it.
  await page.goto("/orders/lookup");
  await expect(
    page.getByRole("heading", { level: 1, name: "Find your order" }),
  ).toBeVisible();
  await checkPage(page, "find-order");
  await find(page, "#A-200", "Asha@Example.test");
  await expect(page).toHaveURL(/\/orders\/lookup\?token=link-200$/);
  await expect(headline(page)).toHaveText("Your order is confirmed");
  await expect(page.getByText("1 × Chicken momo")).toBeVisible();
  // The page it opened is the link's own page: it follows the order.
  await moveTo(page, "PREPARING");
  await expect(headline(page)).toHaveText("Your order is in the kitchen", {
    timeout: 12_000,
  });
  expect(problems).toEqual([]);
});

test("a wrong number or email gets one answer, and too many tries says when to come back", async ({
  page,
}) => {
  await placeCashOrder(page);
  await page.goto("/orders/lookup");
  const answer =
    "We could not find an order with that number and email. Check both and try again.";
  // A right number with a wrong email, a wrong number with the right email,
  // and a pair that matches nothing all read the same.
  for (const [number, email] of [
    ["A-200", "someone@else.test"],
    ["A-999", "asha@example.test"],
    ["Z-1", "nobody@nowhere.test"],
  ]) {
    await find(page, number, email);
    await expect(findForm(page).getByRole("alert")).toHaveText(answer);
    await expect(page).toHaveURL(/\/orders\/lookup$/);
  }
  await find(page, "A-200", "someone@else.test");
  await expect(findForm(page).getByRole("alert")).toHaveText(
    "Too many tries. Please try again in 2 minutes.",
  );
  await checkPage(page, "find-order-too-many");
});

test("a cancelled order says who cancelled it, why, and what happens to the money", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await placeCashOrder(page);
  const cancelled = await page.request.post(`${mock}/test/guest-order`, {
    data: {
      status: "CANCELLED",
      changedBy: "00000000-0000-4000-8000-000000000777",
      reason: "We ran out of chicken momo before we could start your order.",
      payment: "REFUNDED",
      refunded: "13.50",
    },
  });
  expect(cancelled.status()).toBe(204);
  await expect(headline(page)).toHaveText("This order was cancelled", {
    timeout: 12_000,
  });
  await expect(
    page.getByText(/^Namche Kitchen cancelled it at /),
  ).toBeVisible();
  const refund = page.getByRole("region", { name: "Refund on its way" });
  await expect(refund).toContainText("$13.50");
  await expect(refund).toContainText("Going back to the card you paid with.");
  await expect(
    page.getByRole("region", { name: "Why it was cancelled" }),
  ).toContainText("We ran out of chicken momo");
  await expect(step(page, "Order received")).toBeVisible();
  await expect(step(page, "Cancelled by the restaurant")).toBeVisible();
  // Nothing more to pay, and no way to pay shown.
  await expect(page.getByRole("button", { name: "Pay by card" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("link", { name: "Order something else" }),
  ).toHaveAttribute("href", "/menu");
  // The pointer still rests where the order button was, which is where a
  // link now is. Measure the page as it looks with nothing pointed at.
  await page.mouse.move(0, 0);
  await checkPage(page, "order-cancelled");
  if (
    test.info().project.name === "phone" &&
    hasBoard("ThemeHimalCancelledPhone")
  )
    await besideBoard(browser, page, "ThemeHimalCancelled", "order-cancelled");
  expect(problems).toEqual([]);
});

test("an order paid in cash never speaks of a card, also when it is cancelled", async ({
  page,
}) => {
  await placeCashOrder(page);
  const change = async (data: object) => {
    const done = await page.request.post(`${mock}/test/guest-order`, { data });
    expect(done.status()).toBe(204);
  };
  const paid = { payment: "PAID", paymentMethod: "CASH_AT_TILL" };
  await change({ status: "PREPARING", ...paid });
  await expect(page.getByText("Paid in cash", { exact: true })).toBeVisible({
    timeout: 12_000,
  });
  await expect(page.getByText(/Paid online/)).toHaveCount(0);
  await change({ status: "CANCELLED", payment: "REFUNDED", refunded: "13.50" });
  const money = page.getByRole("region", { name: "Refunded" });
  await expect(money).toContainText("$13.50", { timeout: 12_000 });
  await expect(money).toContainText("The restaurant gave this back to you.");
  await expect(money).not.toContainText(/card|bank/i);
});

test("the link's token is not sent on to other sites", async ({ page }) => {
  await placeCashOrder(page);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute(
    "content",
    "no-referrer",
  );
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
});
