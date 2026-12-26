import { expect, type Page, test } from "@playwright/test";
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
  await page.getByLabel("Email").fill("asha@example.test");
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

test("a link that opens no order says so", async ({ page }) => {
  await page.goto("/orders/lookup?token=nope");
  await expect(page.getByRole("alert").first()).toContainText(
    "We could not find this order.",
  );
  // A crafted address is no link at all, and asks the backend nothing.
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/")) asked.push(request.url());
  });
  await page.goto("/orders/lookup?token=..%2F..%2Fme");
  await expect(
    page.getByText(
      "Open this page with the link in your order confirmation email.",
    ),
  ).toBeVisible();
  expect(asked.filter((url) => /lookup|\/me/.test(url))).toEqual([]);
  await page.goto("/orders/lookup");
  await expect(
    page.getByText(
      "Open this page with the link in your order confirmation email.",
    ),
  ).toBeVisible();
});
