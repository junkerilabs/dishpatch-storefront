import { expect, test } from "@playwright/test";
import { signOut } from "./admin";
import { checkPage, watch } from "./check-page";
import { standInForStripe } from "./stripe-stand-in";

// Desktop and phone share one stand-in backend. Start each test from its seed.
test.beforeEach(async ({ request }) => {
  const reset = await request.post("http://localhost:4010/test/reset");
  expect(reset.status()).toBe(204);
});

test("a guest orders, using the keyboard for the Base UI select", async ({
  page,
}) => {
  const problems = watch(page);
  // The order is paid by card: no test reaches the real Stripe.
  await standInForStripe(page);
  await page.goto("/order-proof");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Namche Kitchen",
  );
  await expect(
    page.getByRole("button", { name: "Sold out: Thukpa" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Add Chicken momo" }).click();
  await page.getByRole("button", { name: "Add Chicken momo" }).click();
  await expect(page.getByText("2 × Chicken momo $25.00")).toBeVisible();

  const submit = page.getByRole("button", { name: "Place order" });
  await submit.click();
  await expect(page.getByText("Enter your name")).toBeVisible();
  await expect(page.getByLabel("Name")).toBeFocused();
  await page.getByLabel("Name").fill("Asha Rai");
  await page.getByLabel("Email", { exact: true }).fill("asha@example.com");
  await page.getByLabel("Phone").fill("12");

  const payment = page.getByRole("combobox", { name: "Payment" });
  await payment.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toBeVisible();
  // A full-page screenshot resizes the window, which closes the select.
  await checkPage(page, "select-open", false);
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await expect(payment).toHaveText("Card online");
  await expect(payment).toBeFocused();

  await submit.click();
  // The server's own rule is never shown: plain words are.
  await expect(page.getByText("Enter a valid phone number.")).toBeVisible();
  await expect(page.getByText(/must match/)).toHaveCount(0);
  await page.getByLabel("Phone").fill("+12125550123");
  await submit.click();
  await expect(page.getByRole("status")).toHaveText("Order A-200 received");
  await checkPage(page, "ordered");
  expect(problems).toEqual([]);
});

test("an owner stays signed in across a reload, a lapsed token and until sign-out", async ({
  page,
  request,
  context,
}) => {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill("owner@demo.example");
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();

  // Nothing a script can read holds a token.
  const readable = await page.evaluate(() =>
    JSON.stringify([
      { ...localStorage },
      { ...sessionStorage },
      document.cookie,
    ]),
  );
  expect(readable).not.toMatch(/token-\d|refresh_token/);
  const cookie = (await context.cookies()).find(
    ({ name }) => name === "refresh_token",
  );
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Strict" });

  await page.reload();
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
  await expect(
    page
      .locator("[data-order]")
      .filter({ hasText: "Asha" })
      .filter({ visible: true }),
  ).toHaveCount(1);

  // The access token runs out. The next request renews it without a sign-in.
  await request.post("http://localhost:4010/test/expire-tokens");
  await page
    .getByRole("button", { name: "Mark as in progress" })
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "Mark as ready for order A-102" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sign in" })).toHaveCount(0);

  await signOut(page);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("two tabs share one renewal", async ({ page, request, context }) => {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill("owner@demo.example");
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
  const second = await context.newPage();
  await second.goto("/admin/orders");
  await expect(second.getByRole("heading", { name: "Orders" })).toBeVisible();

  const seen = async () =>
    (await request.get("http://localhost:4010/test/seen")).json();
  const before = (await seen()).refreshes;
  await request.post("http://localhost:4010/test/expire-tokens");
  // Both tabs need a new token at the same moment. Each moves an order of its
  // own, since a change in one tab shows in the other at once.
  const ready = (tab: typeof page, order: string) =>
    tab.getByRole("button", { name: `Mark as ready for order ${order}` });
  await Promise.all([
    page.getByRole("button", { name: "Mark as in progress" }).first().click(),
    ready(second, "A-101").click(),
  ]);
  for (const tab of [page, second]) {
    await expect(ready(tab, "A-102")).toBeVisible();
    await expect(ready(tab, "A-101")).toHaveCount(0);
  }
  expect((await seen()).refreshes - before).toBe(1);

  // Signing out in one tab signs the other out too.
  await signOut(page);
  await expect(second.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("the Stripe and Turnstile scripts load", async ({ page }) => {
  await page.goto("/");
  for (const [url, global] of [
    ["https://js.stripe.com/v3/", "Stripe"],
    ["https://challenges.cloudflare.com/turnstile/v0/api.js", "turnstile"],
  ]) {
    // Not addScriptTag: in Firefox that also fails on what a script tries and
    // the page's security rules stop, though the script loads and works.
    await page.evaluate((src) => {
      document.head.append(
        Object.assign(document.createElement("script"), { src }),
      );
    }, url);
    await page.waitForFunction((name) => name in window, global);
  }
});

test("each address shows its own restaurant, or says there is none", async ({
  page,
}) => {
  await page.goto("http://lotus.localhost:3100/order-proof");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Lotus Thai",
  );
  await expect(page.getByText("Pad see ew")).toBeVisible();
  await expect(page.getByText("Chicken momo")).toHaveCount(0);

  const unknown = await page.goto("http://nobody.localhost:3100/");
  expect(unknown?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "There is no restaurant at this address",
  );
  await checkPage(page, "restaurant-unknown");

  const suspended = await page.goto("http://closed.localhost:3100/admin");
  expect(suspended?.status()).toBe(403);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Online ordering is paused for this restaurant",
  );
  await checkPage(page, "restaurant-suspended");
});
