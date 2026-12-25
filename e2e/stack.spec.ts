import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

/** Fails the test on any page error, console error or refused request. */
function watch(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    // The browser logs each 4xx itself; the tests cause those on purpose.
    if (message.type() === "error" && !/status of 4\d\d/.test(message.text()))
      problems.push(message.text());
  });
  return problems;
}

// Desktop and phone share one stand-in backend. Start each test from its seed.
test.beforeEach(async ({ request }) => {
  const reset = await request.post("http://localhost:4010/test/reset");
  expect(reset.status()).toBe(204);
});

async function checkPage(page: Page, name: string, fullPage = true) {
  // Popups fade in over 100 ms. Check the page people see, not a faded frame.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
  await test.info().attach(name, {
    body: await page.screenshot({ fullPage }),
    contentType: "image/png",
  });
}

test("a guest orders, using the keyboard for the Base UI select", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("/");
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
  await page.getByLabel("Email").fill("asha@example.com");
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
  await expect(page.getByText("Not a phone number")).toBeVisible();
  await page.getByLabel("Phone").fill("+12125550123");
  await submit.click();
  await expect(page.getByRole("status")).toHaveText("Order A-200 received");
  await checkPage(page, "ordered");
  expect(problems).toEqual([]);
});

test("an owner signs in, sorts, and starts an order from a dialog", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("/admin");
  await page.getByLabel("Email").fill("owner@example.com");
  await page.getByLabel("Password").fill("wrong");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("INVALID_CREDENTIALS")).toBeVisible();
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByRole("cell", { name: "Other" })).toBeVisible();
  await page.getByRole("button", { name: "Guest" }).click();
  await expect(page.getByRole("row").nth(1)).toContainText("Asha");
  await expect(page.locator(".recharts-bar-rectangle")).toHaveCount(2);

  const start = page.getByRole("button", { name: "Start preparing" }).first();
  await start.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await checkPage(page, "dialog");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(start).toBeFocused();

  // Someone else changes the order while the dialog is open.
  await start.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.evaluate(async () => {
    const headers = { Authorization: "Bearer token-1", "If-Match": '"1"' };
    const { orders } = await (
      await fetch("/api/v1/orders", { headers })
    ).json();
    const asha = orders.find(
      (o: { guestName: string }) => o.guestName === "Asha",
    );
    await fetch(`/api/v1/orders/${asha.id}/status`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: "PREPARING" }),
    });
  });
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("alertdialog")).toContainText(
    "Someone else changed this order",
  );
  await page.getByRole("button", { name: "Reload" }).click();
  await expect(page.getByRole("row", { name: /Asha/ })).toContainText(
    "Preparing",
  );
  await checkPage(page, "orders");
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  expect(problems).toEqual([]);
});

test("an owner stays signed in across a reload, a lapsed token and until sign-out", async ({
  page,
  request,
  context,
}) => {
  await page.goto("/admin");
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
  await expect(page.getByRole("row", { name: /Asha/ })).toBeVisible();

  // The access token runs out. The next request renews it without a sign-in.
  await request.post("http://localhost:4010/test/expire-tokens");
  await page.getByRole("button", { name: "Start preparing" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Sign in" })).toHaveCount(0);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("two tabs share one renewal", async ({ page, request, context }) => {
  await page.goto("/admin");
  await page.getByLabel("Email").fill("owner@demo.example");
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
  const second = await context.newPage();
  await second.goto("/admin");
  await expect(second.getByRole("heading", { name: "Orders" })).toBeVisible();

  const seen = async () =>
    (await request.get("http://localhost:4010/test/seen")).json();
  const before = (await seen()).refreshes;
  await request.post("http://localhost:4010/test/expire-tokens");
  // Both tabs need a new token at the same moment.
  const open = (tab: typeof page) =>
    tab.getByRole("button", { name: "Start preparing" }).first().click();
  await Promise.all([open(page), open(second)]);
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(second.getByRole("dialog")).toBeVisible();
  expect((await seen()).refreshes - before).toBe(1);

  // Signing out in one tab signs the other out too.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(second.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("a guest account cannot open the admin", async ({ page }) => {
  await page.goto("/admin");
  await page.getByLabel("Email").fill("customer@demo.example");
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByText("This page is for the restaurant's staff"),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Orders" })).toHaveCount(0);
  await checkPage(page, "staff-only");
});

test("the Stripe and Turnstile scripts load", async ({ page }) => {
  await page.goto("/");
  for (const [url, global] of [
    ["https://js.stripe.com/v3/", "Stripe"],
    ["https://challenges.cloudflare.com/turnstile/v0/api.js", "turnstile"],
  ]) {
    await page.addScriptTag({ url });
    expect(await page.evaluate((name) => name in window, global)).toBe(true);
  }
});

test("each address shows its own restaurant, or says there is none", async ({
  page,
}) => {
  await page.goto("http://lotus.localhost:3100/");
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
