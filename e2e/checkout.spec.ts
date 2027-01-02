import { expect, type Page, test } from "@playwright/test";
import { asTyped, dayAhead, dayButton, dayField } from "./calendar";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

async function toCheckout(page: Page) {
  await page.goto("/menu");
  await page.getByRole("link", { name: "Add Chicken momo" }).click();
  const sheet = page.getByRole("dialog", { name: "Chicken momo" });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await page.goto("/cart");
  await page.getByRole("link", { name: "Go to checkout" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout");
}
const fill = async (page: Page, phone = "+12175550123") => {
  await page.getByLabel("Full name").fill("Asha Rai");
  await page.getByLabel("Email").fill("asha@example.test");
  await page.getByLabel("Mobile number").fill(phone);
};
// The page a guest came from can stay in the document, hidden, so what is
// read here is what shows.
const total = (page: Page) =>
  page.getByTestId("total").filter({ visible: true });
const checkoutForm = (page: Page) =>
  page.getByRole("form", { name: "Checkout" });
const placedCount = async (page: Page) =>
  (await (await page.request.get(`${mock}/test/orders-placed`)).json()).count;

test("a guest checks out: full price, promo code, tip, and one order", async ({
  page,
}) => {
  const problems = watch(page);
  await toCheckout(page);
  await expect(total(page)).toHaveText("$13.50");
  await expect(
    checkoutForm(page).getByText("Tax", { exact: true }),
  ).toBeVisible();
  await expect(
    checkoutForm(page).getByText(/and earn 12 points on this order\./),
  ).toBeVisible();
  await checkPage(page, "checkout");

  // A wrong code is explained before any order exists.
  const code = page.getByRole("textbox", { name: "Promo code" });
  await code.fill("NOPE");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(
    checkoutForm(page).getByText("We do not know that code."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Place pickup order/ }),
  ).toBeDisabled();
  expect(await placedCount(page)).toBe(0);

  // A real code changes the total, and so does a tip.
  await code.fill("MOMO10");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(total(page)).toHaveText("$12.15");
  await expect(checkoutForm(page).getByText("MOMO10 applied")).toBeVisible();
  // A button for each of the location's percentages, with its amount.
  const tips = checkoutForm(page).getByRole("group", { name: "Add a tip" });
  await expect(tips.getByRole("button")).toHaveText([
    "10%$1.25",
    "15%$1.88",
    "20%$2.50",
    "Other",
  ]);
  await tips.getByRole("button", { name: /20%/ }).click();
  // (The stand-in backend prices every tip as $2.00, so only the name of
  // the tip is read here; the amounts are covered by the unit tests.)
  await expect(checkoutForm(page).getByText("Tip · 20%")).toBeVisible();
  await page.getByRole("button", { name: "Other" }).click();
  await page.getByLabel(/Tip amount/).fill("2.00");
  await expect(total(page)).toHaveText("$14.15");

  // A number that is too short is caught here, in plain words (DS-89).
  // The press takes as long as a hand's: the message that comes as the guest
  // leaves the field must not move the button before it is let go.
  await fill(page, "484753294");
  await page
    .getByRole("button", { name: /Place pickup order/ })
    .click({ delay: 120 });
  await expect(
    checkoutForm(page).getByText(/That number is too short/),
  ).toBeVisible();
  await expect(page.getByText(/must match|E\.164/)).toHaveCount(0);
  await expect(page.getByLabel("Mobile number")).toBeFocused();
  expect(await placedCount(page)).toBe(0);

  // Typed the usual way, with no country code: read as a number in the
  // restaurant's own country, and sent in its full form.
  await page.getByLabel("Mobile number").fill("(217) 555-0123");
  // A double tap makes one order.
  await page.getByRole("button", { name: /Place pickup order/ }).dblclick();
  // A cash order has nothing to pay: straight to the order's own page.
  await expect(page).toHaveURL(/\/orders\/lookup\?token=link-200$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Your order is confirmed",
  );
  await expect(
    page.getByText("Order #A-200", { exact: false }).first(),
  ).toBeVisible();
  await expect(page.getByText("$14.15")).toBeVisible();
  expect(await placedCount(page)).toBe(1);
  expect((await lastOrder(page)).guest.phone).toBe("+12175550123");

  // A reload shows the same order, and the cart is empty.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Your order is confirmed",
  );
  expect(await placedCount(page)).toBe(1);
  await page.goto("/cart");
  await expect(page.getByText(/Your order is empty/)).toBeVisible();

  // The code went with that order: the next one in this visit has none.
  await toCheckout(page);
  await expect(total(page)).toHaveText("$13.50");
  await expect(page.getByText("MOMO10 applied")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Promo code" })).toHaveValue(
    "",
  );
  expect(problems).toEqual([]);
});

test("checkout with nothing in the order sends the guest to the menu", async ({
  page,
}) => {
  await page.goto("/checkout");
  await expect(page.getByText(/nothing to check out yet/)).toBeVisible();
  await expect(page.getByRole("link", { name: "See the menu" })).toBeVisible();
});

const lastOrder = async (page: Page) =>
  JSON.parse(
    (await (await page.request.get(`${mock}/test/orders-placed`)).json()).last,
  );

test("a guest has the order delivered: the address is checked, then priced", async ({
  page,
}) => {
  const problems = watch(page);
  await toCheckout(page);
  await expect(total(page)).toHaveText("$13.50");
  await page.getByText("Delivery", { exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Delivery details" }),
  ).toBeVisible();
  // No price until the location has agreed to the address.
  await expect(total(page)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Place delivery order/ }),
  ).toBeDisabled();

  await page.getByLabel("Street address").fill("18 Linden Court");
  await page.getByLabel("City").fill("Springfield");
  await page.getByLabel("State or region").fill("IL");
  await page.getByLabel("ZIP or postal code").fill("99999");
  await page.getByRole("button", { name: "Check this address" }).click();
  await expect(
    page.getByText("That address is outside the area we deliver to."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "switch to pickup" }),
  ).toBeVisible();

  await page.getByLabel("ZIP or postal code").fill("62704");
  await page.getByRole("button", { name: "Check this address" }).click();
  await expect(
    page.getByText("Delivery fee $3.99. Smallest order $10.00."),
  ).toBeVisible();
  await expect(total(page)).toHaveText("$17.49");
  await expect(page.getByText("Delivery fee", { exact: true })).toBeVisible();
  await checkPage(page, "checkout-delivery");

  await page.getByLabel("Drop-off instructions (optional)").fill("Buzzer 4");
  await fill(page);
  await page.getByRole("button", { name: /Place delivery order/ }).click();
  await expect(page).toHaveURL(/\/orders\/lookup\?token=link-200$/);
  expect(await lastOrder(page)).toMatchObject({
    fulfillment: "DELIVERY",
    paymentMethod: "CASH_ON_DELIVERY",
    delivery: {
      address: {
        line1: "18 Linden Court",
        city: "Springfield",
        region: "IL",
        postalCode: "62704",
        countryCode: "US",
      },
      instructions: "Buzzer 4",
    },
  });
  expect(problems).toEqual([]);
});

test("a guest orders for a later time the location offers", async ({
  page,
}) => {
  // Noon at the restaurant, so the evening's times are still to come.
  await page.clock.setFixedTime(new Date(`${dayAhead(0)}T18:00:00Z`));
  await toCheckout(page);
  await expect(
    checkoutForm(page).getByText("As soon as possible", { exact: true }),
  ).toBeVisible();
  await expect(
    checkoutForm(page).getByText("Ready in about 20 minutes"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Change the time" }).click();
  // Two days ahead, the last day, has no times: greyed out. So is the day after.
  await expect(dayButton(page, dayAhead(0))).toBeEnabled();
  const times = page
    .getByRole("group", { name: "Time", exact: true })
    .getByRole("button");
  await expect(times).toHaveCount(2);
  for (const ahead of [2, 3]) {
    const day = dayButton(page, dayAhead(ahead));
    // A day of next month is not on this month's page.
    if (dayAhead(ahead).slice(0, 7) === dayAhead(0).slice(0, 7))
      await expect(day).toBeDisabled();
  }
  // The day can be typed too. One without times is not taken.
  const date = dayField(page);
  await expect(date).toHaveValue(asTyped(dayAhead(0)));
  await date.fill(asTyped(dayAhead(2)));
  await expect(page.getByText(/^No times are open on /)).toBeVisible();
  await checkPage(page, "checkout-typed-closed-day");
  await date.fill(asTyped(dayAhead(1)));
  await expect(dayButton(page, dayAhead(1))).toHaveAccessibleName(/selected/);
  await date.fill(asTyped(dayAhead(0)));
  await expect(dayButton(page, dayAhead(0))).toHaveAccessibleName(/selected/);
  await checkPage(page, "checkout-pick-time");
  await times.first().click();
  await expect(checkoutForm(page).getByText(/^Today, \d:30 pm$/)).toBeVisible();
  await expect(checkoutForm(page).getByText("Scheduled pickup")).toBeVisible();
  await expect(total(page)).toHaveText("$13.50");
  await fill(page);
  await page.getByRole("button", { name: /Place pickup order/ }).click();
  await expect(page).toHaveURL(/\/orders\/lookup\?token=link-200$/);
  expect((await lastOrder(page)).requestedTime).toMatch(/T23:30:00Z$/);

  // Another order in the same visit starts at as soon as possible again.
  await page.goto("/menu");
  await expect(
    page.getByRole("button", { name: /^Pickup time As soon as possible/ }),
  ).toBeVisible();
  await toCheckout(page);
  await expect(
    checkoutForm(page).getByText("As soon as possible", { exact: true }),
  ).toBeVisible();
});

test("a customer gives a phone number once, and checkout shows it after that", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("/sign-in?next=/menu");
  const form = page.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill("customer@demo.example");
  await form.getByLabel("Password", { exact: true }).fill("right");
  await form.getByRole("button", { name: "Sign in" }).click();
  // The whole address: the sign-in page's own ends in "next=/menu".
  await expect(page).toHaveURL("/menu");
  await toCheckout(page);
  const phone = page.getByLabel("Mobile number (optional)");
  await expect(phone).toBeVisible();
  await checkPage(page, "checkout-customer-phone");

  await phone.fill("555");
  await page.getByRole("button", { name: /Place pickup order/ }).click();
  await expect(page.getByText(/That number is too short/)).toBeVisible();
  await phone.fill("(217) 555-0123");
  await page.getByRole("button", { name: /Place pickup order/ }).click();
  await expect(page).toHaveURL(/\/orders\//);
  expect(await lastOrder(page)).not.toHaveProperty("guest");

  // The next order asks for nothing.
  await toCheckout(page);
  await expect(page.getByText("(217) 555-0123")).toBeVisible();
  await expect(phone).toHaveCount(0);
  await checkPage(page, "checkout-customer-phone-known");
  expect(problems).toEqual([]);
});

test("a member uses a reward at checkout, and orders under their account", async ({
  page,
}) => {
  const lotus = "http://lotus.localhost:3100";
  await page.goto(`${lotus}/sign-in?next=/account/rewards`);
  const form = page.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill("customer@demo.example");
  await form.getByLabel("Password", { exact: true }).fill("right");
  await form.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Join rewards" }).click();
  await expect(page.getByText("175 points").first()).toBeVisible();

  await page.goto(`${lotus}/menu`);
  await page.getByRole("link", { name: "Add Pad see ew" }).click();
  const sheet = page.getByRole("dialog", { name: "Pad see ew" });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await page.goto(`${lotus}/checkout`);
  await expect(page.getByText("Demo Customer")).toBeVisible();
  await expect(page.getByLabel("Full name")).toHaveCount(0);
  await page.getByRole("radio", { name: "Pay at pickup" }).check();

  // What the member has, and only the reward that fits can be picked.
  await expect(page.getByText("175 points")).toBeVisible();
  await expect(page.getByText(/This order earns 12\./)).toBeVisible();
  await expect(page.getByRole("radio", { name: /\$10 off/ })).toBeDisabled();
  await page.getByRole("radio", { name: /Free masala chiya/ }).check();
  await expect(total(page)).toHaveText("$10.26");
  await expect(page.getByText("Discount", { exact: true })).toBeVisible();
  await checkPage(page, "checkout-member");

  await page.getByRole("button", { name: /Place pickup order/ }).click();
  await expect(page).toHaveURL(/\/orders\//);
  const sent = await lastOrder(page);
  expect(sent.rewardId).toBeTruthy();
  expect(sent).not.toHaveProperty("guest");
});

test("the cart shows the full price, and a code applied there comes to checkout", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("/menu");
  await page.getByRole("link", { name: "Add Chicken momo" }).click();
  const sheet = page.getByRole("dialog", { name: "Chicken momo" });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await page.goto("/cart");
  await expect(page.getByText("Pickup · Downtown")).toBeVisible();
  await expect(total(page)).toHaveText("$13.50");
  const toCheckoutLink = page.getByRole("link", { name: /Go to checkout/ });
  await expect(toCheckoutLink).toContainText("$13.50");

  await page.getByRole("textbox", { name: "Promo code" }).fill("NOPE");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("We do not know that code.")).toBeVisible();
  await page.getByRole("textbox", { name: "Promo code" }).fill("MOMO10");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(total(page)).toHaveText("$12.15");
  await expect(page.getByText("MOMO10 applied")).toBeVisible();
  await checkPage(page, "cart-priced");

  await toCheckoutLink.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout");
  await expect(checkoutForm(page).getByText("MOMO10 applied")).toBeVisible();
  await expect(total(page)).toHaveText("$12.15");
  expect(problems).toEqual([]);
});

test("on the menu a guest plans the order and takes the running offer", async ({
  page,
  request,
}) => {
  // Noon at the restaurant, so the evening's times are still to come.
  await page.clock.setFixedTime(new Date(`${dayAhead(0)}T18:00:00Z`));
  await request.post(`${mock}/test/announcements`, {
    data: [
      {
        id: "00000000-0000-4000-8000-000000000701",
        type: "OFFER",
        placement: "MENU_PAGE",
        frequency: "ONCE",
        title: "Momo Monday",
        body: "Ten percent off every plate.",
        promoCode: "MOMO10",
      },
    ],
  });
  const problems = watch(page);
  await page.goto("/menu");
  // The same offer also opens as a pop-up, once.
  const popup = page.getByRole("dialog", { name: "Momo Monday" });
  await popup.getByRole("button", { name: "Close" }).click();
  await expect(popup).toBeHidden();

  const offer = page.getByRole("region", { name: "Offer" });
  await expect(offer).toContainText("Momo Monday");
  await offer.getByRole("button", { name: "Apply MOMO10" }).click();
  await expect(offer).toContainText("MOMO10 is on your order");

  // Pickup or delivery, and a time the location offers.
  await expect(page.getByRole("radio", { name: "Pickup" })).toBeChecked();
  await page.getByRole("button", { name: /^Pickup time/ }).click();
  const picker = page.getByRole("dialog", { name: "Pickup time" });
  await expect(picker.getByRole("grid")).toBeVisible();
  await checkPage(page, "menu-pick-time", false);
  await picker.getByRole("button", { name: /:30 pm$/ }).click();
  await expect(picker).toBeHidden();
  await expect(
    page.getByRole("button", { name: /^Pickup time Today, \d:30 pm$/ }),
  ).toBeFocused();
  await checkPage(page, "menu-planned");

  await page.getByRole("link", { name: "Add Chicken momo" }).click();
  const sheet = page.getByRole("dialog", { name: "Chicken momo" });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await page.goto("/cart");
  await expect(page.getByText("MOMO10 applied")).toBeVisible();
  await expect(page.getByText(/^Today, \d:30 pm$/)).toBeVisible();
  await expect(total(page)).toHaveText("$12.15");
  expect(problems).toEqual([]);
  // The next test file starts without this offer.
  await request.post(`${mock}/test/announcements`, { data: [] });
});

test("someone who works here orders as a guest and stays signed in", async ({
  page,
}) => {
  const problems = watch(page);
  // Signed in on the guests' pages: a sign-in at /admin alone is not one here.
  await page.goto("/sign-in?next=/menu");
  const signIn = page.getByRole("form", { name: "Sign in" });
  await signIn.getByLabel("Email").fill("owner@demo.example");
  await signIn.getByLabel("Password", { exact: true }).fill("right");
  await signIn.getByRole("button", { name: "Sign in" }).click();
  // The whole address: the sign-in page's own ends in "next=/menu".
  await expect(page).toHaveURL("/menu");

  // The backend refuses an order sent with a staff account's sign-in.
  const signIns: (string | undefined)[] = [];
  page.on("request", (request) => {
    if (/\/(order-quotes|orders)$/.test(new URL(request.url()).pathname))
      if (request.method() === "POST")
        signIns.push(request.headers().authorization);
  });
  await toCheckout(page);
  await expect(total(page)).toHaveText("$13.50");
  const form = checkoutForm(page);
  await expect(
    form.getByText("You are signed in with a staff account", { exact: false }),
  ).toBeVisible();
  await expect(form.getByText(/Have an account/)).toHaveCount(0);
  await expect(
    form
      .getByRole("group", { name: "Add a tip" })
      .getByRole("button", { name: /10%/ }),
  ).toBeEnabled();
  await checkPage(page, "checkout-staff");
  await fill(page);
  await page.getByRole("button", { name: /Place pickup order/ }).click();
  await expect(page).toHaveURL(/\/orders\/lookup\?token=link-200$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Your order is confirmed",
  );
  expect((await lastOrder(page)).guest.name).toBe("Asha Rai");
  expect(signIns.length).toBeGreaterThan(1);
  expect(new Set(signIns)).toEqual(new Set([undefined]));

  // The admin is still open to them.
  await page.goto("/admin/orders");
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
  expect(problems).toEqual([]);
});
