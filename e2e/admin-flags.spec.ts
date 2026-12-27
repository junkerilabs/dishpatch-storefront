import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

const downtown = "00000000-0000-4000-8000-000000000009";
const disputedOrder = "00000000-0000-4000-8000-000000000100";
const lostOrder = "00000000-0000-4000-8000-000000000102";
const signIn = async (page: Page, role: string, path: string) => {
  await page.goto(path);
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
};
const fits = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth,
  );

test("a manager clears a flagged payment with a note of what was done", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "manager", `/admin/payments?location=${downtown}`);
  await page
    .getByRole("region", { name: "Needs you" })
    .getByRole("link", { name: "Clear flagged payments" })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Flagged payments" }),
  ).toBeVisible();
  const flags = page.getByRole("list", { name: "Flagged payments" });
  // Riverside's flag is not Downtown's.
  await expect(flags.getByRole("listitem")).toHaveCount(1);
  await expect(flags).toContainText("A payment of $186.40 was flagged");
  await expect(flags).toContainText(
    "The order was cancelled before this payment arrived; refund the customer.",
  );
  await expect(page.getByText("Writing a note moves no money")).toBeVisible();
  await expect(
    flags.getByRole("link", { name: "Open the order" }),
  ).toHaveAttribute(
    "href",
    `/admin/orders/${disputedOrder}?location=${downtown}`,
  );
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-flags");

  await flags.getByRole("button", { name: /Write down what was done/ }).click();
  // No note, no clearing.
  await page
    .getByRole("button", { name: "Save the note and clear the flag" })
    .click();
  await expect(
    page.getByText("Write what was done about this payment."),
  ).toBeVisible();
  await page
    .getByLabel("What was done")
    .fill("Refunded the guest from the order.");
  await checkPage(page, "admin-flags-note");
  await page
    .getByRole("button", { name: "Save the note and clear the flag" })
    .click();
  await expect(
    page.getByText(
      "The flag on the payment of $186.40 is cleared and your note is kept with it.",
    ),
  ).toBeVisible();
  await expect(page.getByText("No payment is flagged")).toBeVisible();
  await checkPage(page, "admin-flags-empty");

  // Payments no longer asks for it.
  await page
    .getByRole("link", { name: "Payments", exact: true })
    .first()
    .click();
  await expect(page.getByText("Nothing needs you right now.")).toBeVisible();
  expect(problems).toEqual([]);
});

test("an order shows its dispute and the last day to answer", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", `/admin/orders/${disputedOrder}`);
  const dispute = page.getByRole("region", { name: "Dispute" });
  await expect(dispute).toContainText("The guest’s bank disputes $186.40");
  await expect(dispute).toContainText("The guest says the order never arrived");
  await expect(dispute.getByText("Needs your answer").first()).toBeVisible();
  await expect(dispute).toContainText(
    /Last day to answer: \w+, \w+ \d+, \d{4} · 5 days left/,
  );
  const link = dispute.getByRole("link", {
    name: /Answer it in your Stripe Dashboard/,
  });
  await expect(link).toHaveAttribute("href", "https://dashboard.stripe.com/");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-order-dispute");

  // One that ended says how, and asks for nothing.
  await page.goto(`/admin/orders/${lostOrder}`);
  const lost = page.getByRole("region", { name: "Dispute" });
  await expect(lost).toContainText("Lost");
  await expect(lost).toContainText("Fee returned to you: $0.99");
  await expect(lost.getByRole("link")).toHaveCount(0);
  await checkPage(page, "admin-order-dispute-lost");
  expect(problems).toEqual([]);
});

test("kitchen staff are not shown disputes or flagged payments", async ({
  page,
}) => {
  await signIn(page, "staff", `/admin/orders/${disputedOrder}`);
  await expect(page.getByRole("region", { name: "Items" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Dispute" })).toHaveCount(0);
  await page.goto(`/admin/payments/flagged?location=${downtown}`);
  await expect(
    page.getByRole("list", { name: "Flagged payments" }),
  ).toHaveCount(0);
});
