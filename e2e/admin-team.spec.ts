import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

const downtown = "00000000-0000-4000-8000-000000000009";
const team = `/admin/settings?location=${downtown}&tab=team`;
const signIn = async (page: Page, email: string, password = "right") => {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
};
const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

test("an owner invites a person, who accepts and signs in", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await page.goto(team);
  await signIn(page, "owner@demo.example");
  const table = page.getByRole("table", { name: "Team" });
  await expect(
    table.getByRole("link", { name: "Demo Manager", exact: true }),
  ).toBeVisible();
  // Someone invited earlier is still waiting, and a guest is not on the team.
  await expect(table.getByRole("row", { name: /Waiting Cook/ })).toContainText(
    "Invited",
  );
  await expect(table.getByText("A Guest")).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-team");

  await page.getByRole("button", { name: "Invite", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Invite team member" });
  await dialog.getByLabel("Name").fill("Pat Cook");
  // The address of someone already here is refused in plain words.
  await dialog.getByLabel("Email").fill("staff@demo.example");
  await dialog.getByRole("button", { name: "Send invitation" }).click();
  await expect(dialog.getByText(/already has an account/)).toBeVisible();
  await dialog.getByLabel("Email").fill("pat@demo.example");
  await dialog.getByRole("button", { name: "Send invitation" }).click();

  // Their page opens, where the owner gives them a location.
  await expect(page.getByRole("heading", { name: "Pat Cook" })).toBeVisible();
  await expect(page.getByText("Invitation sent")).toBeVisible();
  await expect(page.getByText(/Select at least one location/)).toBeVisible();
  // It is saved at once, and ticked when the backend has it.
  await page.getByRole("checkbox", { name: "Downtown" }).click();
  await expect(page.getByRole("checkbox", { name: "Downtown" })).toBeChecked();
  await expect(page.getByText(/Select at least one location/)).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-team-person");
  const id = /team\/([^/?]+)/.exec(page.url())?.[1];

  // The invited person, in a browser of their own, uses the emailed link.
  const theirs = await browser.newContext();
  const pat = await theirs.newPage();
  const patProblems = watch(pat);
  await pat.goto("/admin");
  // Until they choose a password there is nothing to sign in with.
  await signIn(pat, "pat@demo.example", "a long one of mine");
  await expect(pat.getByRole("alert").first()).toBeVisible();
  patProblems.length = 0;

  await pat.goto(`/accept-invite?token=invite-${id}`);
  await expect(
    pat.getByRole("heading", { name: "Join Namche Kitchen" }),
  ).toBeVisible();
  expect(await fits(pat)).toBe(true);
  await pat
    .getByLabel("New password", { exact: true })
    .fill("a long one of mine");
  await pat.getByLabel("Confirm password").fill("a long one of mine");
  await pat.getByRole("button", { name: "Save password" }).click();
  await expect(
    pat.getByRole("heading", { name: "Password saved" }),
  ).toBeVisible();
  await pat.getByRole("link", { name: "Sign in" }).click();
  await signIn(pat, "pat@demo.example", "a long one of mine");
  // Staff land on the orders, and have no Settings to open.
  await expect(pat.getByRole("heading", { name: "Orders" })).toBeVisible();
  await expect(pat.getByRole("link", { name: "Settings" })).toHaveCount(0);
  expect(patProblems).toEqual([]);

  // The link worked once.
  await pat.goto(`/accept-invite?token=invite-${id}`);
  await pat
    .getByLabel("New password", { exact: true })
    .fill("another long one");
  await pat.getByLabel("Confirm password").fill("another long one");
  await pat.getByRole("button", { name: "Save password" }).click();
  await expect(
    pat.getByRole("heading", { name: "This invitation no longer works" }),
  ).toBeVisible();
  await theirs.close();

  // Back with the owner, they are no longer waiting.
  await page.reload();
  await expect(page.getByText("Active")).toBeVisible();
  expect(problems).toEqual([]);
});

test("an owner changes a role and disables an account", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await page.goto(team);
  await signIn(page, "owner@demo.example");
  await page.getByRole("link", { name: "Demo Staff", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Demo Staff" })).toBeVisible();

  // The role changes only after the question is answered.
  await page.getByRole("radio", { name: "Manager" }).click();
  const ask = page.getByRole("dialog", {
    name: "Change Demo Staff’s role to Manager?",
  });
  await expect(ask.getByText(/signed out on every device/)).toBeVisible();
  await ask.getByRole("button", { name: "Change role" }).click();
  await expect(page.getByText("Role changed to Manager.")).toBeVisible();

  await page.getByRole("button", { name: "Deactivate account" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Deactivate account" })
    .click();
  await expect(
    page.getByRole("button", { name: "Reactivate account" }),
  ).toBeVisible();
  await expect(page.getByText("Inactive").first()).toBeVisible();
  expect(problems).toEqual([]);

  // A disabled account cannot sign in.
  const theirs = await browser.newContext();
  const staff = await theirs.newPage();
  await staff.goto("/admin");
  await signIn(staff, "staff@demo.example");
  await expect(staff.getByRole("alert").first()).toBeVisible();
  await theirs.close();
});

test("the only owner keeps their role and their account", async ({ page }) => {
  const problems = watch(page);
  await page.goto(team);
  await signIn(page, "owner@demo.example");
  await page.getByRole("link", { name: "Demo Owner", exact: true }).click();
  await expect(page.getByText("You can’t change your own role.")).toBeVisible();
  await expect(
    page.getByText("You can’t deactivate your own account."),
  ).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /account/ })).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("a manager invites staff only, and cannot change an owner", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto(team);
  await signIn(page, "manager@demo.example");
  await page.getByRole("button", { name: "Invite", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Invite team member" });
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await expect(
    dialog.getByText(/Only an owner can invite managers and owners/),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("link", { name: "Demo Owner", exact: true }).click();
  await expect(
    page.getByText("Only an owner can change the role of owners."),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Locations" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /account/ })).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("a manager adds an employee with a PIN, changes it and removes them", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto(team);
  await signIn(page, "manager@demo.example");
  await page.getByRole("button", { name: "Add team member" }).click();
  const dialog = page.getByRole("dialog", { name: "Add team member" });
  await dialog.getByLabel("Name").fill("Ana Lopez");
  await dialog.getByLabel("PIN").fill("1234");
  await dialog.getByRole("button", { name: "Add team member" }).click();
  await expect(dialog.getByText(/Choose a different one/)).toBeVisible();
  await checkPage(page, "admin-team-add-employee");
  await dialog.getByLabel("PIN").fill("4071");
  await dialog.getByRole("button", { name: "Add team member" }).click();

  await expect(page.getByRole("heading", { name: "Ana Lopez" })).toBeVisible();
  await expect(page.getByText("Team member added")).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-team-employee");

  await page.getByRole("button", { name: "Change PIN" }).click();
  const pin = page.getByRole("dialog", { name: "Change Ana Lopez’s PIN" });
  await pin.getByLabel("New PIN").fill("925813");
  await pin.getByRole("button", { name: "Save PIN" }).click();
  await expect(page.getByText(/PIN changed/)).toBeVisible();

  await page.getByRole("button", { name: "Deactivate team member" }).click();
  await page
    .getByRole("dialog", { name: "Deactivate Ana Lopez?" })
    .getByRole("button", { name: "Deactivate team member" })
    .click();
  await expect(
    page.getByRole("button", { name: "Reactivate team member" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Team" }).click();
  await expect(page.getByRole("row", { name: /Ana Lopez/ })).toContainText(
    "Inactive",
  );
  expect(problems).toEqual([]);
});

test("an owner sets somebody's pay, and lets a manager see it", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await page.goto(team);
  await signIn(page, "owner@demo.example");
  await page.getByRole("link", { name: "Demo Staff", exact: true }).click();
  await page.getByLabel("Number", { exact: true }).fill("1042");
  await page.getByRole("button", { name: "Save number" }).click();
  await expect(page.getByText("Number saved.")).toBeVisible();
  const pay = page.getByRole("region", { name: "Pay" });
  await expect(pay.getByText("Not set")).toBeVisible();
  const dialog = page.getByRole("dialog", { name: "Demo Staff’s pay" });
  const set = async (amount: string, day: string) => {
    await dialog.getByLabel("Hourly rate (USD)").fill(amount);
    await dialog.getByLabel("Start date").fill(day);
    await dialog.getByRole("button", { name: "Save pay" }).click();
    await expect(dialog).toBeHidden();
  };
  await pay.getByRole("button", { name: "Set pay" }).click();
  await set("15", "2026-01-01");
  await expect(pay.getByText(/an hour since/)).toContainText("$15.00");
  await pay.getByRole("button", { name: "Change pay" }).click();
  await checkPage(page, "admin-team-change-pay");
  await set("16.50", "2026-06-01");
  await expect(pay.getByText(/an hour since/)).toContainText("$16.50");
  await pay.getByRole("button", { name: /^Remove \$15.00/ }).click();
  await page
    .getByRole("dialog", { name: "Remove this rate?" })
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(pay.getByText(/Removed by/)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-team-pay");

  // A manager knows nothing of it until the owner allows it.
  const theirs = await browser.newContext();
  const manager = await theirs.newPage();
  await manager.goto(team);
  await signIn(manager, "manager@demo.example");
  await manager.getByRole("link", { name: "Demo Staff", exact: true }).click();
  await expect(
    manager.getByRole("heading", { name: "Demo Staff" }),
  ).toBeVisible();
  await expect(manager.getByRole("region", { name: "Pay" })).toHaveCount(0);

  await page.getByRole("link", { name: "Team" }).click();
  await page.getByRole("link", { name: "Demo Manager", exact: true }).click();
  const allow = page.getByRole("switch", { name: "Can see pay" });
  await expect(allow).not.toBeChecked();
  await allow.click();
  await expect(allow).toBeChecked();
  await manager.reload();
  await expect(manager.getByRole("region", { name: "Pay" })).toContainText(
    "$16.50",
  );
  await theirs.close();
  expect(problems).toEqual([]);
});

test("a manager resets the code app of someone who lost their phone", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto(team);
  await signIn(page, "manager@demo.example");
  await page.getByRole("link", { name: "Demo Staff", exact: true }).click();
  await page
    .getByRole("button", { name: "Reset two-step verification" })
    .click();
  const dialog = page.getByRole("dialog");
  // They have none here, so nothing is reset, and it says so.
  await dialog
    .getByRole("button", { name: "Reset two-step verification" })
    .click();
  await expect(dialog.getByText(/doesn’t use two-step/)).toBeVisible();
  await checkPage(page, "admin-team-reset-code-app", false);
  expect(problems).toEqual([]);
});
