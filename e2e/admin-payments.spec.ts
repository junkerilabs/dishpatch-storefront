import { expect, type Page, test } from "@playwright/test";
import { besideBoard, boardsDir } from "./boards";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

const downtown = "00000000-0000-4000-8000-000000000009";
const riverside = "00000000-0000-4000-8000-000000000010";
const signIn = async (page: Page, role: string, path: string) => {
  await page.goto(path);
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
};
const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

test("an owner sees where a location's card money is", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", `/admin/payments?location=${downtown}`);
  await expect(page.getByRole("heading", { name: "Payments" })).toBeVisible();
  await expect(page.getByText("Payouts on")).toBeVisible();
  const band = page.getByLabel("Payout summary");
  await expect(band).toContainText("Thursday, December 24");
  await expect(band).toContainText("Example Bank ending 6789");
  await expect(band.getByText("$1,206.35")).toBeVisible();
  await expect(band.getByText("$38,912.40")).toBeVisible();

  const payouts = page.getByRole("region", { name: "Payouts" });
  await expect(payouts.getByRole("row")).toHaveCount(11);
  await expect(payouts.getByText("In transit")).toBeVisible();
  await expect(payouts.getByText("Failed")).toBeVisible();

  const needs = page.getByRole("region", { name: "Action needed" });
  await expect(needs.getByText("$186.40 payment flagged")).toBeVisible();
  // Riverside's flag is not Downtown's.
  await expect(needs.getByText(/processing fee/)).toHaveCount(0);
  const refunds = page.getByRole("region", { name: "Recent refunds" });
  await expect(refunds.getByRole("listitem").first()).toContainText("A-101");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-payments");
  if (boardsDir())
    await besideBoard(browser, page, "AdminPayments", "admin-payments");

  await payouts.getByRole("button", { name: "Show older payouts" }).click();
  await expect(payouts.getByRole("row")).toHaveCount(15);

  // A payout opens with what adds up to it.
  await payouts.getByRole("link", { name: /^Dec 19/ }).click();
  await expect(
    page.getByRole("heading", { name: /^Payout of \$/ }),
  ).toBeVisible();
  await expect(page.getByText("Payout rejected by bank")).toBeVisible();
  await expect(page.getByText(/The bank account is closed/)).toBeVisible();
  const sum = page.getByRole("region", { name: "Summary" });
  await expect(sum).toContainText("Example Bank ending 6789");
  await expect(
    page
      .getByRole("region", { name: "Transactions" })
      .getByRole("link", { name: "A-101" }),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-payout");
  await page
    .getByRole("navigation", { name: "Breadcrumb" })
    .getByRole("link", { name: "Payments" })
    .click();
  await expect(page.getByRole("heading", { name: "Payments" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("each state of the Stripe account says what to do next", async ({
  page,
  request,
}) => {
  const problems = watch(page);
  // Riverside has not started.
  await signIn(page, "owner", `/admin/payments?location=${riverside}`);
  await expect(page.getByText("Set up card payments")).toBeVisible();
  await expect(page.getByRole("region", { name: "Payouts" })).toHaveCount(0);
  await checkPage(page, "admin-payments-not-started");

  const put = (state: string) =>
    request.post("http://localhost:4010/test/payment-account", {
      data: { locationId: riverside, state },
    });
  await put("ONBOARDING");
  await page.reload();
  await expect(page.getByText("Finish Stripe setup")).toBeVisible();

  await put("RESTRICTED");
  await page.reload();
  await expect(page.getByText("Stripe needs more details")).toBeVisible();
  await expect(page.getByText("Bank account for payouts")).toBeVisible();
  await expect(
    page.getByText("Other: company registration number"),
  ).toBeVisible();
  // Riverside has the surcharge option, so the server's example is shown.
  await expect(
    page.getByRole("region", { name: "Fees on a $40 order" }),
  ).toContainText("You keep$42.68");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-payments-restricted");

  await put("DISCONNECTED");
  await page.reload();
  await expect(page.getByText("Stripe account disconnected")).toBeVisible();
  expect(problems).toEqual([]);
});

test("a manager sees refunds and flagged payments, not payouts", async ({
  page,
}) => {
  await signIn(page, "manager", `/admin/payments?location=${downtown}`);
  await expect(page.getByRole("heading", { name: "Payments" })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Recent refunds" }).getByRole("listitem"),
  ).toHaveCount(4);
  await expect(page.getByText("$186.40 payment flagged")).toBeVisible();
  await expect(page.getByRole("region", { name: "Payouts" })).toHaveCount(0);
  await expect(page.getByText("Payouts on")).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-payments-manager");

  await page.goto(`/admin/payments/payouts/po_1?location=${downtown}`);
  await expect(page.getByText("Only owners can see payouts")).toBeVisible();
});
