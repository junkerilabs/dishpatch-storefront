import { expect, type Locator, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

const signIn = async (page: Page, role = "owner") => {
  await page.goto("/admin/promos");
  await page.getByLabel("Email").fill(`${role}@demo.example`);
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
/** A guest with one chicken momo, at checkout. */
async function toCheckout(guest: Page) {
  await guest.goto("/menu");
  await guest.getByRole("link", { name: "Add Chicken momo" }).click();
  const sheet = guest.getByRole("dialog", { name: "Chicken momo" });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await guest.goto("/cart");
  await guest.getByRole("link", { name: "Go to checkout" }).click();
  await expect(guest.getByRole("heading", { level: 1 })).toHaveText("Checkout");
}
// A page that was left can stay in the document, hidden.
const shown = (locator: Locator) => locator.filter({ visible: true });
const total = (guest: Page) =>
  guest.getByTestId("total").filter({ visible: true });
const apply = async (guest: Page, code: string) => {
  await guest.getByRole("textbox", { name: "Promo code" }).fill(code);
  await guest.getByRole("button", { name: "Apply" }).click();
};

test("an owner makes a promo code, a guest uses it at checkout, and the owner switches it off", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const problems = watch(page);
  await signIn(page);
  await expect(
    page.getByText("No promo codes yet. “New promo code” makes the first one."),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);

  // The form: only the fields of its kind, and the offer in one sentence.
  await page.getByRole("link", { name: "New promo code" }).click();
  await expect(
    page.getByRole("heading", { name: "New promo code" }),
  ).toBeVisible();
  await expect(page.getByLabel("Percent to take off")).toBeVisible();
  await page.getByRole("radio", { name: "Amount off" }).check();
  await expect(page.getByLabel("Percent to take off")).toHaveCount(0);
  await page.getByRole("radio", { name: "Percent off" }).check();
  await page.getByRole("button", { name: "Save code" }).click();
  await expect(page.getByText("Give the code guests will type.")).toBeVisible();
  await page.getByLabel("Code", { exact: true }).fill("winter20");
  await page.getByLabel("Percent to take off").fill("20");
  await page.getByLabel("Uses in all").fill("50");
  await expect(page.getByTestId("promo-sentence")).toHaveText(
    /^Guests who type WINTER20 get 20% off the order\. 50 uses in all\. From .+, with no end date\.$/,
  );
  await expect(
    page.getByText(/Times are on Downtown’s clock/).first(),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-promo-new");
  await page.getByRole("button", { name: "Save code" }).click();
  await expect(
    page.getByText("Saved. Guests can use the code at checkout now."),
  ).toBeVisible();
  await expect(page).toHaveURL(
    /\/admin\/promos\/codes\/[0-9a-f-]{36}\?saved=1$/,
  );
  await expect(
    page.getByText("No order has used this code yet."),
  ).toBeVisible();

  // A guest types it at checkout, in any case, and places the order.
  const guest = await (await browser.newContext()).newPage();
  await toCheckout(guest);
  await expect(total(guest)).toHaveText("$13.50");
  await apply(guest, "Winter20");
  await expect(total(guest)).toHaveText("$11.00");
  await guest.getByLabel("Full name").fill("Asha Rai");
  await guest.getByLabel("Email").fill("asha@example.test");
  await guest.getByLabel("Mobile number").fill("+12175550123");
  await guest.getByRole("button", { name: /Place pickup order/ }).click();
  await expect(guest).toHaveURL(/\/orders\//);

  // The owner sees the use, with the server's numbers.
  await page.reload();
  const uses = page.getByRole("region", { name: "Uses" });
  await expect(uses.getByText("$2.50").first()).toBeVisible();
  await expect(
    uses.getByRole("table").getByText("Without an account"),
  ).toBeVisible();
  await expect(
    uses.getByText(/It stops at the newest 10,000 uses\./),
  ).toBeVisible();
  const download = page.waitForEvent("download");
  await uses.getByRole("button", { name: "Export uses (CSV)" }).click();
  expect((await download).suggestedFilename()).toBe("winter20-uses.csv");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-promo-uses");

  // The list: what guests get, how often it was used, and the switch.
  await page
    .getByRole("navigation", { name: "Breadcrumb" })
    .getByRole("link", { name: "Rewards and promos" })
    .click();
  const row = page.getByRole("row").filter({ hasText: "WINTER20" });
  await expect(row).toContainText("20% off the order");
  await expect(row).toContainText("1 of 50");
  await expect(row).toContainText("$2.50");
  await expect(row).toContainText("No end date");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-promos");
  await page
    .getByRole("switch", {
      name: "WINTER20 is on. Switching it off archives it",
    })
    .click();
  await expect(
    page.getByText("No promo codes yet. “New promo code” makes the first one."),
  ).toBeVisible();

  // Switched off: the next guest cannot use it.
  const later = await (await browser.newContext()).newPage();
  await toCheckout(later);
  await apply(later, "WINTER20");
  await expect(
    later.getByText("That code is not running right now."),
  ).toBeVisible();
  await expect(
    later.getByRole("button", { name: /Place pickup order/ }),
  ).toBeDisabled();

  // And it comes back from "Switched off".
  await page.getByRole("button", { name: "Switched off" }).click();
  await expect(page).toHaveURL(/view=off/);
  await page
    .getByRole("switch", {
      name: "WINTER20 is off. Switch it on to bring it back",
    })
    .click();
  await expect(page.getByText("No code is switched off.")).toBeVisible();
  await later.reload();
  await apply(later, "WINTER20");
  await expect(total(later)).toHaveText("$11.00");
  expect(problems).toEqual([]);
});

test("a second code cannot take a name that is in use", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "New promo code" }).click();
  await page.getByLabel("Code", { exact: true }).fill("momo10");
  await page.getByRole("radio", { name: "Spend and save" }).check();
  await page.getByLabel("Amount to take off").fill("5");
  await page.getByLabel("Spend that earns it").fill("30");
  await expect(page.getByTestId("promo-sentence")).toHaveText(
    /get \$5\.00 off when the order comes to \$30\.00 or more\./,
  );
  await page.getByRole("button", { name: "Save code" }).click();
  await expect(
    page.getByText(/Another code already has this name/),
  ).toBeVisible();
  await expect(page.getByLabel("Code", { exact: true })).toHaveValue("MOMO10");

  // With another name it is saved, and the next new code starts empty: it
  // is a second code, not a change to the first.
  await shown(page.getByLabel("Code", { exact: true })).fill("save5");
  await shown(page.getByRole("button", { name: "Save code" })).click();
  await expect(page.getByRole("heading", { name: "SAVE5" })).toBeVisible();
  const toList = () =>
    shown(
      page
        .getByRole("navigation", { name: "Breadcrumb" })
        .getByRole("link", { name: "Rewards and promos" }),
    ).click();
  await toList();
  await page.getByRole("link", { name: "New promo code" }).click();
  await expect(
    page.getByRole("heading", { name: "New promo code" }),
  ).toBeVisible();
  await expect(shown(page.getByLabel("Code", { exact: true }))).toHaveValue("");
  await shown(page.getByLabel("Code", { exact: true })).fill("ten");
  await shown(page.getByLabel("Percent to take off")).fill("10");
  await shown(page.getByRole("button", { name: "Save code" })).click();
  await expect(page.getByRole("heading", { name: "TEN" })).toBeVisible();
  await toList();
  await expect(
    page.getByRole("link", { name: "SAVE5", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "TEN", exact: true }),
  ).toBeVisible();
});

test("a manager is told that promo codes are an owner's", async ({ page }) => {
  await signIn(page, "manager");
  await expect(
    page.getByText("Promo codes are an owner’s to set up"),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "New promo code" })).toHaveCount(
    0,
  );
});

test("an owner makes an automatic discount and switches it off", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page);
  const card = page.getByRole("region", { name: "Automatic discounts" });
  await expect(card.getByText("No automatic discounts yet.")).toBeVisible();
  await card.getByRole("link", { name: "Create discount" }).click();
  await expect(
    page.getByRole("heading", { name: "Create discount" }),
  ).toBeVisible();
  await page.getByLabel("Name").fill("Momo for two");
  await page.getByRole("radio", { name: "Buy one, get one" }).check();
  await page.getByLabel("Search the menu").fill("chicken");
  await page.getByRole("checkbox", { name: "Chicken momo" }).first().check();
  await page.getByRole("radio", { name: "Set hours" }).check();
  await page.getByLabel("From", { exact: true }).fill("16:00");
  await page.getByLabel("To", { exact: true }).fill("18:00");
  await expect(page.getByTestId("discount-summary")).toContainText(
    /get 1 free4:00 PM to 6:00 PM/,
  );
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-discount-new");
  await page.getByRole("button", { name: "Save" }).click();

  const made = card.getByRole("row").filter({ hasText: "Momo for two" });
  await expect(made).toContainText("4:00 PM to 6:00 PM");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-discounts");
  await made.getByRole("link", { name: "Momo for two" }).click();
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue(
    "Momo for two",
  );
  await page.goBack();
  await made.getByRole("switch", { name: "Momo for two" }).click();
  await expect(card.getByText("No automatic discounts yet.")).toBeVisible();
  await card.getByRole("button", { name: "Off", exact: true }).click();
  await expect(made).toBeVisible();
  expect(problems).toEqual([]);
});
