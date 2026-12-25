import { expect, type Page, test } from "@playwright/test";
import { besideBoard, boardsDir } from "./boards";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

async function signIn(page: Page, next: string) {
  await page.goto(`/sign-in?next=${next}`);
  const form = page.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill("customer@demo.example");
  await form.getByLabel("Password", { exact: true }).fill("right");
  await form.getByRole("button", { name: "Sign in" }).click();
}

test("someone who is not signed in is sent to sign in, and comes back", async ({
  page,
}) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount$/);
  const form = page.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill("customer@demo.example");
  await form.getByLabel("Password", { exact: true }).fill("right");
  await form.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Your account" }),
  ).toBeVisible();
});

test("a customer saves an address, changes their details and signs out", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await signIn(page, "/account");
  await expect(
    page.getByRole("heading", { level: 1, name: "Your account" }),
  ).toBeVisible();
  // Not offered, because the backend has none of them.
  await expect(
    page.getByText(
      /Mobile number|Payment methods|text message|Download my data|Delete my account/i,
    ),
  ).toHaveCount(0);

  // An address: add, see it, make another the default, remove.
  const addresses = page.getByRole("region", { name: "Saved addresses" });
  await addresses.getByRole("button", { name: "Add an address" }).click();
  let form = addresses.getByRole("form", { name: "Add an address" });
  await form.getByLabel(/Name for this address/).fill("Home");
  await form.getByLabel("Street address").fill("12 Hill Road");
  await form.getByLabel("City").fill("Denver");
  await form.getByLabel("State or region").fill("CO");
  await form.getByLabel("Postal code").fill("80202");
  await form.getByLabel("Use as my default address").check();
  await form.getByRole("button", { name: "Save address" }).click();
  await expect(addresses.getByRole("status")).toHaveText("Address added.");
  await expect(addresses.locator("[data-address]")).toContainText([
    /Home\s*Default/,
  ]);

  await addresses.getByRole("button", { name: "Add an address" }).click();
  form = addresses.getByRole("form", { name: "Add an address" });
  await form.getByLabel("Street address").fill("40 Lake Street");
  await form.getByLabel("City").fill("Denver");
  await form.getByLabel("State or region").fill("CO");
  await form.getByLabel("Postal code").fill("80203");
  await form.getByRole("button", { name: "Save address" }).click();
  await expect(addresses.locator("[data-address]")).toHaveCount(2);

  await addresses.getByRole("button", { name: "Edit 40 Lake Street" }).click();
  form = addresses.getByRole("form", { name: "Edit address" });
  await expect(form.getByLabel("Street address")).toHaveValue("40 Lake Street");
  await form.getByLabel(/Name for this address/).fill("Work");
  await form.getByLabel("Use as my default address").check();
  await form.getByRole("button", { name: "Save address" }).click();
  await expect(addresses.getByRole("status")).toHaveText("Address saved.");
  // One default at a time.
  await expect(addresses.getByText("Default", { exact: true })).toHaveCount(1);
  await expect(
    addresses.locator("[data-address]").filter({ hasText: "Work" }),
  ).toContainText("Default");

  // The name, and it shows in the page at once.
  const details = page.getByRole("region", { name: "Personal details" });
  await details.getByLabel("Full name").fill("Asha Rai");
  await details.getByRole("button", { name: "Save name" }).click();
  await expect(details.getByRole("status")).toHaveText("Saved.");
  await expect(
    page.getByRole("complementary", { name: "Your account" }),
  ).toContainText("Asha Rai");

  await checkPage(page, "guest-account");
  if (boardsDir())
    await besideBoard(browser, page, "ThemeHimalAccount", "account");

  await addresses.getByRole("button", { name: "Remove Home" }).click();
  await expect(addresses.getByRole("status")).toHaveText("Address removed.");
  await expect(addresses.locator("[data-address]")).toHaveCount(1);

  // Order emails.
  const emails = page.getByRole("region", { name: "Notifications" });
  await expect(emails.getByLabel(/Order updates by email/)).toBeChecked();
  await emails.getByLabel(/Order updates by email/).uncheck();
  await expect(emails.getByRole("status")).toHaveText(
    "Order update emails are off.",
  );

  // A new email address waits for its link.
  const email = page.getByRole("region", { name: "Change email" });
  await email.getByLabel("New email address").fill("asha@new.example");
  await email.getByLabel("Current password").fill("wrong");
  await email.getByRole("button", { name: "Send the link" }).click();
  await expect(email.getByRole("alert")).toHaveText(
    "The current password is not right.",
  );
  await email.getByLabel("Current password").fill("right");
  await email.getByRole("button", { name: "Send the link" }).click();
  await expect(email.getByRole("status")).toContainText(
    "Your email changes only once that link is opened",
  );

  // The password: says what happens to other devices, and keeps this one in.
  const password = page.getByRole("region", { name: "Change password" });
  await expect(
    password.getByText(/signs you out on your other devices/),
  ).toBeVisible();
  await password.getByLabel("Current password").fill("right");
  await password.getByLabel("New password").fill("a new long one");
  await password.getByRole("button", { name: "Change password" }).click();
  await expect(password.getByRole("status")).toContainText(
    "Your password is changed",
  );
  await page.reload();
  await expect(details.getByLabel("Full name")).toHaveValue("Asha Rai");

  await page
    .getByRole("complementary", { name: "Your account" })
    .getByRole("button", { name: "Sign out" })
    .click();
  await expect(page).toHaveURL(/demo\.localhost:3100\/$/);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/sign-in/);
  expect(problems).toEqual([]);
});
