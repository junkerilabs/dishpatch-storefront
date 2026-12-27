import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

const signIn = async (page: Page, role = "owner") => {
  await page.goto("/admin/customers");
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Customers" })).toBeVisible();
};
const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
const guestLinks = (page: Page) =>
  page.getByRole("table", { name: "Guests" }).getByRole("link");

test("an owner reads the groups, opens a guest, disables their account and exports", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const problems = watch(page);
  await signIn(page);
  await expect(page.getByText("3 guests have ordered from you")).toBeVisible();
  await expect(guestLinks(page)).toHaveText([
    "Noor Aziz",
    "Priya Shah",
    "Sam Kim",
  ]);
  const groups = page.getByRole("group", { name: "Guests" });
  await expect(groups.getByRole("link")).toHaveText([
    "All3",
    "Members2",
    "New this month1",
    "Regulars1",
    "Not seen in 60 days1",
  ]);
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-customers");

  // A group, a sort and a search are the server's; the address keeps them.
  await groups.getByRole("link", { name: /Not seen in 60 days/ }).click();
  await expect(page).toHaveURL(/segment=NOT_SEEN_LATELY/);
  await expect(guestLinks(page)).toHaveText(["Sam Kim"]);
  await expect(page.getByText("sam@example.test (no account)")).toBeVisible();
  await groups.getByRole("link", { name: /^All/ }).click();
  await page.getByRole("searchbox", { name: "Search guests" }).fill("noor");
  await expect(guestLinks(page)).toHaveText(["Noor Aziz"]);
  await expect(page).toHaveURL(/q=noor/);

  // One guest's panel.
  await page.getByRole("link", { name: "Noor Aziz" }).click();
  const panel = page.getByRole("region", { name: "Noor Aziz" });
  await expect(panel.getByText("noor@example.test")).toBeVisible();
  await expect(panel.getByText("+12175550164")).toBeVisible();
  await expect(panel.getByText(/22 Birch Lane/)).toBeVisible();
  await expect(panel.getByText("Chicken momo")).toBeVisible();
  await expect(panel.getByRole("link", { name: /A-200/ })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-customer-panel");

  // Disabling says what it does, and is undone with one press.
  await panel.getByRole("button", { name: "Disable account" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Disable Noor Aziz’s account?",
  });
  await expect(dialog).toContainText(
    "You can enable the account again here at any time.",
  );
  await dialog.getByRole("button", { name: "Disable account" }).click();
  await expect(
    panel.getByText("Noor Aziz’s account is disabled. They cannot sign in."),
  ).toBeVisible();
  await page.reload();
  await expect(
    panel.getByText(/This account is disabled: Noor Aziz cannot sign in/),
  ).toBeVisible();
  await panel.getByRole("button", { name: "Enable the account again" }).click();
  await expect(
    panel.getByRole("button", { name: "Disable account" }),
  ).toBeVisible();

  // Only an owner exports, and the page says that each export is recorded.
  await expect(
    page.getByText(/Each export is recorded in the activity log/),
  ).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  expect((await download).suggestedFilename()).toBe("customers.csv");
  expect(problems).toEqual([]);
});

test("a manager searches by a whole email, sees details partly hidden, and cannot export", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "manager");
  await expect(
    page.getByText(/Emails and phone numbers are partly hidden/),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Export" })).toHaveCount(0);
  await expect(page.getByText("n***@example.test")).toBeVisible();
  await expect(page.getByText("noor@example.test")).toHaveCount(0);

  // Part of an email finds nobody; the whole one finds the guest.
  const search = page.getByRole("searchbox", { name: "Search guests" });
  await search.fill("noor@");
  await expect(
    page.getByText(
      "No guest matches. Search by a whole email or a full phone number.",
    ),
  ).toBeVisible();
  await search.fill("noor@example.test");
  await expect(guestLinks(page)).toHaveText(["Noor Aziz"]);
  await page.getByRole("link", { name: "Noor Aziz" }).click();
  const panel = page.getByRole("region", { name: "Noor Aziz" });
  await expect(panel.getByText("n***@example.test")).toBeVisible();
  await expect(panel.getByText("***0164")).toBeVisible();
  await expect(panel.getByText(/Birch Lane/)).toHaveCount(0);
  await expect(panel.getByRole("heading", { name: "Account" })).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-customers-manager");
  expect(problems).toEqual([]);
});

test("staff do not get the customers screen", async ({ page }) => {
  await page.goto("/admin/customers");
  await page.getByLabel("Email").fill("staff@demo.example");
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByText("This screen is not for your role"),
  ).toBeVisible();
});
