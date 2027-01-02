import { expect, type Page, test } from "@playwright/test";
import { besideBoard, boardsDir } from "./boards";
import { checkPage, watch } from "./check-page";
import { standInForStripe } from "./stripe-stand-in";

const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

async function signIn(page: Page, next: string, as = "customer") {
  await page.goto(`/sign-in?next=${next}`);
  const form = page.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill(`${as}@demo.example`);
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

test("the account's cards stand in two stacks on a wide screen", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a phone has one stack");
  await page.setViewportSize({ width: 1962, height: 1158 });
  await signIn(page, "/account");
  const box = async (name: string) => {
    const card = page.getByRole("region", { name, exact: true });
    await expect(card).toBeVisible();
    const found = await card.boundingBox();
    if (!found) throw new Error(`${name} is not drawn`);
    return found;
  };
  await expect(
    page.getByRole("switch", { name: /Order updates by email/ }),
  ).toBeEnabled();
  const stacks = [
    ["Personal details", "Change email", "Change password"],
    ["Saved addresses", "Payment methods", "Notifications"],
  ];
  const tops: number[] = [];
  const lefts: number[] = [];
  for (const names of stacks) {
    const cards = [];
    for (const name of names) cards.push(await box(name));
    tops.push(cards[0].y);
    lefts.push(cards[0].x);
    for (const [index, card] of cards.entries()) {
      if (index === 0) continue;
      const above = cards[index - 1];
      expect(card.x).toBeCloseTo(above.x, 0);
      // The same gap under every card, however short its neighbour is.
      expect(card.y - (above.y + above.height)).toBeCloseTo(16, 0);
    }
  }
  expect(tops[1]).toBeCloseTo(tops[0], 0);
  expect(lefts[1]).toBeGreaterThan(lefts[0]);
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
    page.getByText(/text message|Download my data|Delete my account/i),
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
  await details.getByLabel(/Mobile number/).fill("555");
  await details.getByRole("button", { name: "Save changes" }).click();
  await expect(details.getByRole("alert")).toContainText("too short");
  await details.getByLabel(/Mobile number/).fill("217 555 0123");
  await details.getByRole("button", { name: "Save changes" }).click();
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
  await expect(details.getByLabel(/Mobile number/)).toHaveValue(
    "(217) 555-0123",
  );

  await page
    .getByRole("complementary", { name: "Your account" })
    .getByRole("button", { name: "Sign out" })
    .click();
  await expect(page).toHaveURL(/demo\.localhost:3100\/$/);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/sign-in/);
  expect(problems).toEqual([]);
});

for (const role of ["owner", "staff"])
  test(`the ${role} sees their own details, and nothing only a customer has`, async ({
    page,
  }) => {
    const problems = watch(page);
    const refused: string[] = [];
    await signIn(page, "/account", role);
    // Signed in before the page is opened again, or the sign-in is cut off.
    await expect(
      page.getByRole("heading", { level: 1, name: "Your account" }),
    ).toBeVisible();
    page.on("response", (response) => {
      if (response.status() >= 400) refused.push(response.url());
    });
    // Orders and rewards are a customer's: an old link leads to the profile.
    for (const path of ["/account", "/account/orders", "/account/rewards"]) {
      await page.goto(path);
      await expect(page).toHaveURL("/account");
      await expect(
        page.getByRole("heading", { level: 1, name: "Your account" }),
      ).toBeVisible();
      await expect(page.getByRole("main").getByRole("region")).toHaveCount(3);
      for (const name of [
        "Personal details",
        "Change email",
        "Change password",
      ])
        await expect(page.getByRole("region", { name })).toBeVisible();
      await expect(
        page
          .getByRole("navigation", { name: "Account pages" })
          .getByRole("link"),
      ).toHaveText(["Profile"]);
      await page.waitForLoadState("networkidle");
      await expect(page.getByText(/We could not/)).toHaveCount(0);
    }
    expect(refused).toEqual([]);
    await checkPage(page, `account-${role}`);
    expect(problems).toEqual([]);
  });

test("a customer sees the cards Stripe keeps for them, chooses the default and removes one", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await signIn(page, "/account");
  const panel = page.getByRole("region", { name: "Payment methods" });
  await expect(panel.getByText("Visa ending 4242").first()).toBeVisible();
  await expect(panel.getByText("Expires 08/34")).toBeVisible();
  await expect(panel.getByText("Expired 01/24")).toBeVisible();
  await expect(panel.getByText("Saved at Downtown").first()).toBeVisible();
  await checkPage(page, "account-cards");
  if (boardsDir())
    await besideBoard(browser, page, "ThemeHimalAccount", "account-cards");
  await panel
    .getByRole("button", { name: "Edit American Express ending 0005" })
    .click();
  const visa = panel.getByRole("listitem").filter({ hasText: "Visa" });
  const amex = panel.getByRole("listitem").filter({ hasText: "American" });
  await expect(visa.getByText("Default", { exact: true })).toBeVisible();
  await amex.getByRole("button", { name: "Make default" }).click();
  await expect(amex.getByText("Default", { exact: true })).toBeVisible();
  await expect(visa.getByText("Default", { exact: true })).toHaveCount(0);
  await panel
    .getByRole("button", { name: "Edit American Express ending 0005" })
    .click();
  await panel
    .getByRole("button", { name: "Remove American Express ending 0005" })
    .click();
  await expect(panel.getByText("Card removed.")).toBeVisible();
  await expect(panel.getByRole("listitem")).toHaveCount(1);
  expect(problems).toEqual([]);
});

test("a customer adds a card in Stripe's own form, without an order", async ({
  page,
}) => {
  const problems = watch(page);
  const asked = await standInForStripe(page);
  await signIn(page, "/account");
  const panel = page.getByRole("region", { name: "Payment methods" });
  await expect(panel.getByRole("listitem")).toHaveCount(2);
  // Stripe's script is not on the account page until it is needed.
  expect(asked).toEqual([]);
  await panel.getByRole("button", { name: "Add a card" }).click();
  await panel.getByRole("button", { name: "Save card" }).click();
  await expect(
    panel.getByText("Your card number is incomplete."),
  ).toBeVisible();
  await checkPage(page, "account-add-card");
  await panel.getByLabel("Card number").fill("ok");
  await panel.getByRole("button", { name: "Save card" }).click();
  await expect(panel.getByText("Card added.")).toBeVisible();
  await expect(panel.getByText("Mastercard ending 4444").first()).toBeVisible();
  expect(problems).toEqual([]);
});
