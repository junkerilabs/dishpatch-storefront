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
    page.getByText(/arrives right beside the “order placed” one/),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-settings-emails");

  await ready.click();
  await page.getByLabel("Reply-to address").fill("kitchen@nowhere.invalid");
  await page.getByRole("button", { name: "Save order emails" }).click();
  // The backend refuses the address, and the form says so under the field.
  await expect(page.getByText("This address cannot get mail.")).toBeVisible();
  await page.getByLabel("Reply-to address").fill("kitchen@demo.example");
  await page.getByRole("button", { name: "Save order emails" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();

  await page.reload();
  await expect(ready).toHaveAttribute("aria-checked", "false");
  await expect(page.getByLabel("Reply-to address")).toHaveValue(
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
  await choice("Your other website", "List only").focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByText("Its emails are read and compared, and no order is made."),
  ).toBeVisible();
  await choice("DoorDash", "Live").click();
  await expect(page.getByText(/Live since/)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-settings-email-sources");

  await page.reload();
  for (const [place, mode] of [
    ["Your other website", "List only"],
    ["DoorDash", "Live"],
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
  const account = page.getByRole("region", { name: "Your own email account" });
  await account.getByLabel("Sender name").fill("Demo Diner");
  await account.getByLabel("Sender address").fill("orders@demo.example");
  await account.getByLabel("Mail server").fill("smtp.demo.example");
  await account.getByLabel("User name").fill("orders@demo.example");
  await account.getByRole("button", { name: "Check and save" }).click();
  await expect(
    account.getByText("Enter the password for this server and user name."),
  ).toBeVisible();
  await account.getByLabel("Password").fill("wrong");
  await account.getByRole("button", { name: "Check and save" }).click();
  await expect(account.getByText("Not saved")).toBeVisible();
  await account.getByLabel("Password").fill("right");
  await account.getByRole("button", { name: "Check and save" }).click();
  await expect(account.getByText(/^The account works\./)).toBeVisible();
  await account.getByRole("button", { name: "Email me a test" }).click();
  await expect(account.getByText(/^Sent\. Look for it/)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-settings-mail-account");

  await page.reload();
  await expect(account.getByLabel("Mail server")).toHaveValue(
    "smtp.demo.example",
  );
  await expect(account.getByLabel("Password")).toHaveValue("");
  await account.getByRole("button", { name: "Remove the account" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove the account" })
    .click();
  await expect(account.getByText(/^Removed\./)).toBeVisible();
  expect(problems).toEqual([]);
});

test("an owner sets the sales tax of a new location that charges none", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", `/admin/settings?location=${downtown}&tab=fees`);
  const rate = page.getByLabel("Sales tax rate (%)");
  await expect(rate).toHaveValue("8.25");
  const warning = page.getByText("Guests are charged no sales tax");
  await expect(warning).toHaveCount(0);
  const save = page.getByRole("button", { name: "Save tax rate" });
  await rate.fill("0");
  await save.click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  await expect(warning).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-settings-tax-none");

  // The location's own screen says so too, and leads back here.
  await page.getByRole("tab", { name: "Location and hours" }).click();
  await expect(
    page.getByText(/Downtown charges guests no sales tax/),
  ).toBeVisible();
  await checkPage(page, "admin-settings-location-no-tax");
  await page.getByRole("link", { name: "Set the tax rate" }).click();

  await rate.fill("8.875");
  await expect(
    page.getByText(/A \$20\.00 order gets \$1\.78 in tax/),
  ).toBeVisible();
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
  const gap = page.getByRole("table", { name: "A $40.00 order, by card" });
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

  await page.getByRole("tab", { name: "Plan" }).click();
  await expect(page).toHaveURL(/tab=plan/);
  const plans = page.getByRole("table", { name: "Plans" });
  await expect(plans.getByRole("row", { name: /Riverside/ })).toContainText(
    "Trial ending",
  );
  await expect(page.getByText(/The trial ends in 3 days\./)).toBeVisible();
  const extras = page.getByRole("table", { name: "Extras" });
  await expect(extras.getByRole("row", { name: /Your own app/ })).toContainText(
    "works until Jan 31, 2027",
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
  await page.getByRole("tab", { name: "Fees and tax" }).click();
  await expect(
    page.getByText("Only an owner sees who pays the fees."),
  ).toBeVisible();
  await expect(page.getByText("8.25%")).toBeVisible();
  await page.getByRole("tab", { name: "Security" }).click();
  await expect(page.getByLabel("Current password")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open the activity log" }),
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

test("staff set up their sign-in code app, save the recovery codes and turn it off", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "staff", "/admin/account");
  const card = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Sign-in code app" }) });
  await expect(card.getByText("Off", { exact: true })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-code-app-off");

  await card.getByRole("button", { name: "Set up" }).click();
  await page.keyboard.type("wrong");
  await page.keyboard.press("Enter");
  await expect(
    page.getByText("That is not your current password."),
  ).toBeVisible();
  await page.getByLabel("Your password", { exact: true }).fill("right");
  await page.keyboard.press("Enter");
  const code = page.getByLabel("Code from your app");
  await expect(code).toBeFocused();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-code-app-scan");
  await page.keyboard.type("123456");
  await page.keyboard.press("Enter");

  const codes = page.getByRole("region", { name: "Your recovery codes" });
  await expect(codes).toBeFocused();
  await expect(codes.getByRole("listitem")).toHaveCount(10);
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-code-app-codes");
  const saving = page.waitForEvent("download");
  await codes.getByRole("button", { name: "Download" }).click();
  expect((await saving).suggestedFilename()).toBe("recovery-codes.txt");
  await codes.getByRole("button", { name: "I have saved them" }).click();
  await expect(
    card.getByText("You have 10 recovery codes left."),
  ).toBeVisible();
  await expect(card.getByText("On", { exact: true })).toBeVisible();

  await card.getByRole("button", { name: "Turn off" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("textbox")).toBeFocused();
  await page.keyboard.type("123456");
  await checkPage(page, "admin-code-app-turn-off", false);
  await page.keyboard.press("Enter");
  await expect(card.getByText("Your code app is off.")).toBeVisible();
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
  test(`the ${role} chooses their till PIN`, async ({ page }) => {
    const problems = watch(page);
    await signIn(page, role, path);
    const form = page.getByRole("form", { name: "Your till PIN" });
    const save = async (pin: string, again = pin) => {
      await form.getByLabel("New PIN", { exact: true }).fill(pin);
      await form.getByLabel("New PIN again").fill(again);
      await form.getByRole("button", { name: "Save PIN" }).click();
    };
    await save("4071", "4072");
    await expect(form).toContainText("The two PINs are not the same.");
    await save("1234");
    await expect(form).toContainText(
      "That PIN can’t be used. Choose a different one.",
    );
    await checkPage(page, `admin-till-pin-${role}`);
    await save("4071");
    await expect(form).toContainText("PIN saved.");
    await expect(form.getByLabel("New PIN", { exact: true })).toHaveValue("");
    await expect(form.getByLabel("New PIN again")).toHaveValue("");
    expect(page.url()).not.toContain("4071");
    // The refused one and the saved one were two of the five in an hour.
    for (const pin of ["4072", "4073", "4074"]) {
      await save(pin);
      await expect(form).toContainText("PIN saved.");
    }
    await save("4075");
    await expect(form).toContainText("The PIN was not saved");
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
  await page.getByLabel("New password again").fill("a-new-password");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(
    page.getByText("That is not your current password."),
  ).toBeVisible();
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
  await page.getByRole("link", { name: "Open the activity log" }).click();
  await expect(
    page.getByRole("heading", { name: "Activity log" }),
  ).toBeVisible();
  const table = page.getByRole("table", { name: "Activity" });
  const first = table.getByRole("row").nth(1);
  await expect(first).toContainText("Signed in");
  await expect(first).toContainText("Demo Owner");
  await expect(
    table.getByRole("row", { name: /Changed who pays the fees/ }).first(),
  ).toContainText("Heyord");
  await expect(
    table.getByRole("row", { name: /A new kind of event/ }).first(),
  ).toContainText("Someone no longer on the team");
  // No code is shown as it is.
  expect(await table.textContent()).not.toMatch(/[A-Z]+_[A-Z]+/);
  await expect(page.getByText("Showing 1–50 of 53")).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-activity");
  await page.getByRole("link", { name: "Next" }).click();
  await expect(page.getByText("Showing 51–53 of 53")).toBeVisible();
  expect(problems).toEqual([]);
});
