import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

const downtown = "00000000-0000-4000-8000-000000000009";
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

test("an owner turns an order email off, and it stays off", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(
    page,
    "owner",
    `/admin/settings?location=${downtown}&tab=emails`,
  );
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  const ready = page.getByRole("switch", { name: "Ready for pickup" });
  await expect(ready).toHaveAttribute("aria-checked", "true");
  // Orders accept themselves at Downtown, and the screen says what follows.
  await expect(
    page.getByText(/Orders are auto-accepted, so guests get this with their/),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-settings-emails");

  await ready.click();
  await page.getByLabel("Reply-to email").fill("kitchen@nowhere.invalid");
  await page.getByRole("button", { name: "Save" }).click();
  // The backend refuses the address, and the form says so under the field.
  await expect(page.getByText("This address cannot get mail.")).toBeVisible();
  await page.getByLabel("Reply-to email").fill("kitchen@demo.example");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();

  await page.reload();
  await expect(ready).toHaveAttribute("aria-checked", "false");
  await expect(page.getByLabel("Reply-to email")).toHaveValue(
    "kitchen@demo.example",
  );
  expect(problems).toEqual([]);
});

test("an owner turns every email to guests off, and on again", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(
    page,
    "owner",
    `/admin/settings?location=${downtown}&tab=emails`,
  );
  const all = page.getByRole("switch", { name: "Send emails to guests" });
  const accepted = page.getByRole("switch", { name: "Order accepted" });
  await expect(all).toHaveAttribute("aria-checked", "true");
  await all.click();
  await expect(page.getByText(/^Emails to guests are off\./)).toBeVisible();
  await expect(accepted).toHaveAttribute("aria-checked", "false");
  await expect(accepted).toBeDisabled();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-settings-emails-off");

  await page.reload();
  await expect(all).toHaveAttribute("aria-checked", "false");
  await all.click();
  await expect(page.getByText(/^Emails to guests are on/)).toBeVisible();
  await expect(accepted).toHaveAttribute("aria-checked", "true");
  expect(problems).toEqual([]);
});

test("a manager chooses which places' emails bring orders", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(
    page,
    "manager",
    `/admin/settings?location=${downtown}&tab=emails`,
  );
  const choice = (place: string, mode: string) =>
    page
      .getByRole("group", { name: place })
      .getByRole("button", { name: mode, exact: true });
  await expect(choice("DoorDash", "Off")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await choice("Other website", "Test").focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByText("Emails are checked, but no orders are created."),
  ).toBeVisible();
  await choice("DoorDash", "On").click();
  await expect(page.getByText(/^On since /)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-settings-email-sources");

  await page.reload();
  for (const [place, mode] of [
    ["Other website", "Test"],
    ["DoorDash", "On"],
    ["Grubhub", "Off"],
  ] as const)
    await expect(choice(place, mode)).toHaveAttribute("aria-pressed", "true");
  expect(problems).toEqual([]);
});

test("an owner sets up the restaurant's own email account, tests it and removes it", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(
    page,
    "owner",
    `/admin/settings?location=${downtown}&tab=emails`,
  );
  const account = page.getByRole("region", { name: "Email account" });
  await account.getByLabel("Sender name").fill("Demo Diner");
  await account.getByLabel("Sender address").fill("orders@demo.example");
  await account.getByLabel("SMTP server").fill("smtp.demo.example");
  await account.getByLabel("Username").fill("orders@demo.example");
  await account.getByRole("button", { name: "Connect" }).click();
  await expect(
    account.getByText("Enter the password for this account."),
  ).toBeVisible();
  await account.getByLabel("Password").fill("wrong");
  await account.getByRole("button", { name: "Connect" }).click();
  await expect(account.getByText("Not saved")).toBeVisible();
  await account.getByLabel("Password").fill("right");
  await account.getByRole("button", { name: "Connect" }).click();
  await expect(
    account.getByText(/^Connected\. Guest emails now come from this address\./),
  ).toBeVisible();
  await account.getByRole("button", { name: "Send test email" }).click();
  await expect(
    account.getByText("Test email sent to your sign-in email."),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-settings-mail-account");

  await page.reload();
  await expect(account.getByLabel("SMTP server")).toHaveValue(
    "smtp.demo.example",
  );
  await expect(account.getByLabel("Password")).toHaveValue("");
  await account.getByRole("button", { name: "Remove account" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove account" })
    .click();
  await expect(account.getByText(/^Removed\./)).toBeVisible();
  expect(problems).toEqual([]);
});

test("an owner sets the sales tax of a new location that charges none", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", `/admin/settings?location=${downtown}&tab=fees`);
  const rate = page.getByLabel("Tax rate (%)");
  await expect(rate).toHaveValue("8.25");
  const warning = page.getByText("No sales tax is charged");
  await expect(warning).toHaveCount(0);
  const save = page.getByRole("button", { name: "Save" });
  await rate.fill("0");
  await save.click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  await expect(warning).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-settings-tax-none");

  // The location's own screen says so too, and leads back here.
  await page.getByRole("tab", { name: "Locations" }).click();
  await expect(
    page.getByText(/No sales tax is charged at this location\./),
  ).toBeVisible();
  await checkPage(page, "admin-settings-location-no-tax");
  await page.getByRole("link", { name: "Set tax rate" }).click();

  await rate.fill("8.875");
  await expect(page.getByText(/\$1\.78 on a \$20\.00 order\./)).toBeVisible();
  await save.click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  await expect(warning).toHaveCount(0);
  await checkPage(page, "admin-settings-tax-saved");
  await page.reload();
  await expect(rate).toHaveValue("8.875");
  expect(problems).toEqual([]);
});

test("an owner reads the fees and the plan, and accepts the surcharge notice", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", `/admin/settings?location=${downtown}&tab=fees`);
  await expect(page.getByText("Guests pay a service fee.")).toBeVisible();
  const gap = page.getByRole("table", { name: "Example: $40.00 card order" });
  await expect(gap.getByRole("row", { name: /Credit card/ })).toContainText(
    "$42.68",
  );
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-settings-fees");
  await page
    .getByRole("button", { name: "I have read this and accept it" })
    .click();
  await expect(page.getByText(/^Accepted on /)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/^Accepted on /)).toBeVisible();

  await page.getByRole("tab", { name: "Subscriptions" }).click();
  await expect(page).toHaveURL(/tab=plan/);
  const plans = page.getByRole("table", { name: "Subscriptions" });
  await expect(plans.getByRole("row", { name: /Riverside/ })).toContainText(
    "Trial ending",
  );
  await expect(page.getByText(/The trial ends in 3 days\./)).toBeVisible();
  const extras = page.getByRole("table", { name: "Add-ons" });
  await expect(extras.getByRole("row", { name: /Guest app/ })).toContainText(
    "Ends Jan 31, 2027",
  );
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-settings-plan");
  expect(problems).toEqual([]);
});

test("a manager sets order emails and sees the tax, but not the fees or the activity log", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(
    page,
    "manager",
    `/admin/settings?location=${downtown}&tab=emails`,
  );
  await expect(
    page.getByRole("switch", { name: "Order accepted" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Taxes and fees" }).click();
  await expect(page.getByText("Only owners can see fees.")).toBeVisible();
  await expect(page.getByText("8.25%")).toBeVisible();
  await page.getByRole("tab", { name: "Security" }).click();
  await expect(page.getByLabel("Current password")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "View activity log" }),
  ).toHaveCount(0);
  // The address alone gets a manager no further.
  await page.goto("/admin/activity");
  await expect(
    page.getByText("You don’t have access to this page"),
  ).toBeVisible();
  expect(problems).toEqual([]);
});

test("staff have no settings", async ({ page }) => {
  await signIn(page, "staff", "/admin/settings");
  await expect(
    page.getByText("You don’t have access to this page"),
  ).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
});

test("staff set up two-step verification, save the recovery codes and turn it off", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "staff", "/admin/account");
  const card = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Two-step verification" }),
  });
  await expect(card.getByText("Off", { exact: true })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-code-app-off");

  await card.getByRole("button", { name: "Set up" }).click();
  await page.keyboard.type("wrong");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Incorrect password.")).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill("right");
  await page.keyboard.press("Enter");
  const code = page.getByLabel("6-digit code");
  await expect(code).toBeFocused();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-code-app-scan");
  await page.keyboard.type("123456");
  await page.keyboard.press("Enter");

  const codes = page.getByRole("region", { name: "Recovery codes" });
  await expect(codes).toBeFocused();
  await expect(codes.getByRole("listitem")).toHaveCount(10);
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-code-app-codes");
  const saving = page.waitForEvent("download");
  await codes.getByRole("button", { name: "Download" }).click();
  expect((await saving).suggestedFilename()).toBe("recovery-codes.txt");
  await codes.getByRole("button", { name: "Done" }).click();
  await expect(card.getByText("10 recovery codes left")).toBeVisible();
  await expect(card.getByText("On", { exact: true })).toBeVisible();

  await card.getByRole("button", { name: "Turn off" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("textbox")).toBeFocused();
  await page.keyboard.type("123456");
  await checkPage(page, "admin-code-app-turn-off", false);
  await page.keyboard.press("Enter");
  await expect(card.getByText("Two-step verification is off.")).toBeVisible();
  // The keyboard goes on from here, not from the top of the page.
  await expect(card.getByRole("button", { name: "Set up" })).toBeFocused();
  expect(problems).toEqual([]);
});

for (const [role, path] of [
  ["owner", "/admin/settings?tab=security"],
  ["manager", "/admin/settings?tab=security"],
  // Staff do not see Settings.
  ["staff", "/admin/account"],
] as const)
  test(`the ${role} chooses their POS PIN`, async ({ page }) => {
    const problems = watch(page);
    await signIn(page, role, path);
    const form = page.getByRole("form", { name: "POS PIN" });
    const save = async (pin: string, again = pin) => {
      await form.getByLabel("New PIN", { exact: true }).fill(pin);
      await form.getByLabel("Confirm new PIN").fill(again);
      await form.getByRole("button", { name: "Save PIN" }).click();
    };
    await save("4071", "4072");
    await expect(form).toContainText("PINs don’t match.");
    await save("1234");
    await expect(form).toContainText(
      "That PIN can’t be used. Choose a different one.",
    );
    await checkPage(page, `admin-till-pin-${role}`);
    await save("4071");
    await expect(form).toContainText("PIN saved.");
    await expect(form.getByLabel("New PIN", { exact: true })).toHaveValue("");
    await expect(form.getByLabel("Confirm new PIN")).toHaveValue("");
    expect(page.url()).not.toContain("4071");
    // The refused one and the saved one were two of the five in an hour.
    for (const pin of ["4072", "4073", "4074"]) {
      await save(pin);
      await expect(form).toContainText("PIN saved.");
    }
    await save("4075");
    await expect(form).toContainText("PIN not saved");
    await expect(form).toContainText("Try again in 50 minutes.");
    expect(problems).toEqual([]);
  });

test("a person changes their password and signs out everywhere", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", "/admin/settings?tab=security");
  await page.getByLabel("Current password").fill("wrong");
  await page.getByLabel("New password", { exact: true }).fill("a-new-password");
  await page.getByLabel("Confirm new password").fill("a-new-password");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Incorrect password.")).toBeVisible();
  await page.getByLabel("Current password").fill("right");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(
    page.getByText("Password changed. Your other devices are signed out."),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-settings-security");

  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sign out everywhere" })
    .click();
  await expect(page.getByLabel("Email")).toBeVisible();
  expect(problems).toEqual([]);
});

test("an owner reads the activity log in plain words, page by page", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", "/admin/settings?tab=security");
  await page.getByRole("link", { name: "View activity log" }).click();
  await expect(
    page.getByRole("heading", { name: "Activity log" }),
  ).toBeVisible();
  const table = page.getByRole("table", { name: "Activity" });
  const first = table.getByRole("row").nth(1);
  await expect(first).toContainText("Signed in");
  await expect(first).toContainText("Demo Owner");
  await expect(
    table.getByRole("row", { name: /Changed who pays card fees/ }).first(),
  ).toContainText("Heyord");
  await expect(
    table.getByRole("row", { name: /A new kind of event/ }).first(),
  ).toContainText("Former team member");
  // No code is shown as it is.
  expect(await table.textContent()).not.toMatch(/[A-Z]+_[A-Z]+/);
  await expect(page.getByText("Showing 1–50 of 53")).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-activity");
  await page.getByRole("link", { name: "Next" }).click();
  await expect(page.getByText("Showing 51–53 of 53")).toBeVisible();
  expect(problems).toEqual([]);
});
