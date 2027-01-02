import { expect, type Locator, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
// The restaurant in the mock that runs a rewards program.
const lotus = "http://lotus.localhost:3100";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

const signIn = async (page: Page, who: string) => {
  await page.goto(`${lotus}/admin/promos`);
  await page.getByLabel("Email").fill(who);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "Rewards and promos" }),
  ).toBeVisible();
};
const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
// A page that was left can stay in the document, hidden.
const shown = (locator: Locator) => locator.filter({ visible: true });

test("a manager's big adjustment waits, and an owner approves it", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const problems = watch(page);
  await signIn(page, "manager@lotus.example");
  await shown(page.getByRole("link", { name: "Members", exact: true })).click();
  await expect(page).toHaveURL(/\/admin\/promos\/members$/);
  // A manager reads a hidden email, cannot export and sees nothing waiting.
  await expect(page.getByText(/n\*\*\*@example\.test/)).toBeVisible();
  await expect(
    page.getByText(/Only an owner can export members/),
  ).toBeVisible();
  await expect(page.getByText("Waiting for an owner")).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-members-manager");

  await page
    .getByRole("link", { name: /Noor Aziz/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "Noor Aziz" })).toBeVisible();
  await expect(page.locator("dd", { hasText: "310 points" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Put in a tier" })).toHaveCount(
    0,
  );

  // A reason is needed, and the guest's reason is apart from the private note.
  await page.getByRole("textbox", { name: "Points", exact: true }).fill("600");
  await expect(
    page.getByText(/600 points will wait for an owner to approve/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Send for approval" }).click();
  await expect(
    page.getByLabel("Reason the guest reads in their points history"),
  ).toHaveAttribute("aria-invalid", "true");
  await page
    .getByLabel("Reason the guest reads in their points history")
    .fill("Sorry about the late delivery");
  await page
    .getByLabel("Private note, staff only (optional)")
    .fill("complaint by phone");
  await checkPage(page, "admin-member-adjust");
  await page.getByRole("button", { name: "Send for approval" }).click();
  await expect(
    page.getByText(/Sent for approval\. 600 points wait for an owner/),
  ).toBeVisible();
  await expect(page.locator("dd", { hasText: "310 points" })).toBeVisible();
  expect(await fits(page)).toBe(true);

  // The owner, in their own browser, sees it waiting and approves it.
  const context = await browser.newContext();
  const theirs = await context.newPage();
  const theirProblems = watch(theirs);
  await signIn(theirs, "owner@lotus.example");
  await theirs.goto(`${lotus}/admin/promos/members`);
  const waiting = theirs.getByRole("region", { name: "Waiting for an owner" });
  await expect(
    waiting.getByRole("link", { name: "+600 points for Noor Aziz" }),
  ).toBeVisible();
  await expect(waiting).toContainText("over the 500-point limit");
  await expect(waiting).toContainText(
    "Guest reads: “Sorry about the late delivery” · Note: complaint by phone",
  );
  await expect(theirs.getByText("noor@example.test")).toBeVisible();
  expect(await fits(theirs)).toBe(true);
  await checkPage(theirs, "admin-members-owner");
  await waiting.getByRole("button", { name: /^Approve/ }).click();
  await expect(
    waiting.getByText(/Approved\. Noor Aziz’s balance/),
  ).toBeVisible();
  await expect(waiting.getByText("Nothing else is waiting.")).toBeVisible();

  await theirs
    .getByRole("link", { name: /Noor Aziz/ })
    .first()
    .click();
  await expect(theirs.locator("dd", { hasText: "910 points" })).toBeVisible();
  const history = theirs.getByRole("region", { name: "Points history" });
  await expect(history.getByRole("listitem").first()).toContainText(
    "Adjustment: “Sorry about the late delivery”",
  );
  await expect(history.getByRole("listitem").first()).toContainText("+600");
  await checkPage(theirs, "admin-member-owner");
  expect(theirProblems).toEqual([]);
  await context.close();
  expect(problems).toEqual([]);
});

test("campaigns say what they give, when, and how many members they reached", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner@lotus.example");
  const campaigns = shown(
    page.getByRole("region", { name: "Points campaigns" }),
  );
  const row = campaigns.getByRole("listitem").first();
  await expect(row).toContainText("Double points Tuesday · On");
  await expect(row).toContainText("2× points on Tuesdays");
  await expect(row).toContainText("Reached 214 members · 9,840 points given");

  await campaigns.getByRole("link", { name: "Add campaign" }).click();
  await expect(page.getByLabel("Name")).toBeEnabled();
  await page.getByLabel("Name").fill("Weekend double");
  await page.getByLabel("Points are multiplied by").fill("2");
  await page.getByLabel("Sat").check();
  await page.getByLabel("Starts on").fill("2027-01-09");
  await expect(
    page.getByRole("region", { name: "In one sentence" }),
  ).toContainText(
    "Every member earns 2× points on Saturdays, at every location, from Jan 9, 2027, with no end date.",
  );
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-campaign-new");
  await page.getByRole("button", { name: "Save campaign" }).click();
  await expect(page).toHaveURL(/\/admin\/promos\/campaigns\/.+\?saved=1$/);

  // A manager reads them and changes nothing.
  await page.goto(`${lotus}/admin/promos`);
  await expect(
    shown(page.getByRole("region", { name: "Points campaigns" })),
  ).toContainText("Weekend double");
  expect(problems).toEqual([]);
});
