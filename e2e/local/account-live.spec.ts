import { expect, test } from "@playwright/test";
import { checkPage, watch } from "../check-page";
import { accounts, password } from "./backend";

test("a customer changes their name and keeps an address, on the real backend", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("/sign-in?next=/account");
  const signIn = page.getByRole("form", { name: "Sign in" });
  await signIn.getByLabel("Email").fill(accounts.customer);
  await signIn.getByLabel("Password", { exact: true }).fill(password);
  await signIn.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Your account" }),
  ).toBeVisible();

  // The name: changed, then put back as it was.
  const details = page.getByRole("region", { name: "Personal details" });
  const nameWas = await details.getByLabel("Full name").inputValue();
  for (const name of [`${nameWas} Test`, nameWas]) {
    await details.getByLabel("Full name").fill(name);
    await details.getByRole("button", { name: "Save changes" }).click();
    await expect(details.getByRole("status")).toHaveText("Saved.");
    await expect(
      page.getByRole("complementary", { name: "Your account" }),
    ).toContainText(name);
  }

  // An address: added, edited with its version, removed again.
  const addresses = page.getByRole("region", { name: "Saved addresses" });
  const street = `${Date.now()} Test Street`;
  // The backend keeps addresses only for a confirmed email address, and the
  // seeded customer's may not be: then the page says so and offers no form.
  const add = addresses.getByRole("button", { name: "Add an address" });
  const unconfirmed = addresses.getByText(/confirm your email/);
  await expect(add.or(unconfirmed)).toBeVisible();
  if (await unconfirmed.isVisible()) {
    await expect(add).toHaveCount(0);
    await expect(
      details.getByRole("button", { name: "Resend link" }),
    ).toBeVisible();
    expect(problems.filter((problem) => !/403/.test(problem))).toEqual([]);
    return;
  }
  await addresses.getByRole("button", { name: "Add an address" }).click();
  let form = addresses.getByRole("form", { name: "Add an address" });
  await form.getByLabel("Street address").fill(street);
  await form.getByLabel("City").fill("Denver");
  await form.getByLabel("State").fill("CO");
  await form.getByLabel("ZIP code").fill("80202");
  await form.getByRole("button", { name: "Save address" }).click();
  await expect(addresses.getByRole("status")).toHaveText("Address added.");
  await addresses.getByRole("button", { name: `Edit ${street}` }).click();
  form = addresses.getByRole("form", { name: "Edit address" });
  await form.getByLabel(/Address name/).fill("Live test");
  await form.getByRole("button", { name: "Save address" }).click();
  await expect(addresses.getByRole("status")).toHaveText("Address saved.");
  await page.reload();
  await addresses.getByRole("button", { name: "Remove Live test" }).click();
  await expect(addresses.getByRole("status")).toHaveText("Address removed.");
  await expect(addresses.getByText(street)).toHaveCount(0);

  // Order emails: switched, then put back.
  const emails = page.getByRole("region", { name: "Notifications" });
  const toggle = emails.getByLabel(/Order updates by email/);
  await expect(toggle).toBeEnabled();
  const wasOn = await toggle.isChecked();
  for (const on of [!wasOn, wasOn]) {
    await toggle.click();
    // Not pressable again until the backend has answered.
    await expect(toggle).toBeEnabled();
    await expect(emails.getByRole("status")).toHaveText("Saved.");
    await expect(toggle).toBeChecked({ checked: on });
  }
  expect(problems).toEqual([]);
});

test("a customer's order history reads from the real backend", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("/sign-in?next=/account/orders");
  const signIn = page.getByRole("form", { name: "Sign in" });
  await signIn.getByLabel("Email").fill(accounts.customer);
  await signIn.getByLabel("Password", { exact: true }).fill(password);
  await signIn.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Your orders" }),
  ).toBeVisible();
  // Either the customer's orders, each with its dishes, or the empty state.
  const order = page.locator("[data-order]").first();
  const none = page.getByText("No orders yet.");
  await expect(order.or(none)).toBeVisible();
  if (await order.isVisible()) await expect(order).toContainText(/\d+ × \S/);
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  expect(problems).toEqual([]);
});

for (const role of ["owner", "manager", "staff"] as const)
  test(`the ${role}'s account page asks for nothing the real backend refuses`, async ({
    page,
  }) => {
    const problems = watch(page);
    await page.goto("/sign-in?next=/account");
    const signIn = page.getByRole("form", { name: "Sign in" });
    await signIn.getByLabel("Email").fill(accounts[role]);
    await signIn.getByLabel("Password", { exact: true }).fill(password);
    await signIn.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Your account" }),
    ).toBeVisible();
    const refused: string[] = [];
    page.on("response", (response) => {
      if (response.status() >= 400)
        refused.push(`${response.status()} ${response.url()}`);
    });
    await page.reload();
    await expect(
      page.getByRole("region", { name: "Change password" }),
    ).toBeVisible();
    await expect(page.getByLabel("Full name")).not.toHaveValue("");
    await page.waitForLoadState("networkidle");
    await expect(page.getByText(/couldn't be/)).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("region")).toHaveCount(3);
    expect(refused).toEqual([]);
    await checkPage(page, `account-live-${role}`);
    expect(problems).toEqual([]);
  });
