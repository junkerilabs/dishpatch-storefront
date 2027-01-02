import { expect, type Page, test } from "@playwright/test";
import { watch } from "./check-page";
import { tabTo, walk } from "./keyboard";

// DS-85: no mouse and no finger anywhere in this file. Every step is a key.
const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

test("a guest orders with the keyboard alone, from home to the order's page", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const problems = watch(page);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  // The first stop jumps over the header.
  await tabTo(page, page.getByRole("link", { name: "Skip to the page" }), 1);
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();

  await page.goto("/menu");
  await page.waitForLoadState("networkidle");
  await tabTo(page, page.getByRole("link", { name: "Add Chicken momo" }));
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Chicken momo" });
  await expect(sheet).toBeVisible();
  await tabTo(page, sheet.getByRole("button", { name: /Add to order/ }), 30);
  await page.keyboard.press("Enter");
  await expect(sheet).toBeHidden();
  // The keyboard is back on the dish the guest came from.
  await expect(
    page.getByRole("link", { name: "Add Chicken momo" }),
  ).toBeFocused();
  await page.waitForLoadState("networkidle");

  // With a dish in the order, a phone has a bar over the end of the screen.
  expect.soft((await walk(page)).wrong).toEqual([]);
  expect.soft((await walk(page, { back: true })).wrong).toEqual([]);

  await tabTo(page, page.getByRole("link", { name: "Cart, 1 item" }).first());
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/cart$/);
  await tabTo(page, page.getByRole("button", { name: "One more" }));
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("listitem").filter({ hasText: "Chicken momo" }),
  ).toContainText("$25.00");
  await tabTo(page, page.getByRole("link", { name: /Go to checkout/ }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout");

  for (const [label, words] of [
    ["Full name", "Asha Rai"],
    ["Email", "asha@example.test"],
    ["Mobile number", "(217) 555-0123"],
  ]) {
    await tabTo(page, page.getByLabel(label, { exact: true }));
    await page.keyboard.type(words);
  }
  expect.soft((await walk(page)).wrong).toEqual([]);
  expect.soft((await walk(page, { back: true })).wrong).toEqual([]);
  const place = page.getByRole("button", { name: /Place pickup order/ });
  await expect(place).toBeEnabled();
  await tabTo(page, place);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/orders\/lookup\?token=link-200$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Your order is confirmed",
  );
  const { stops, wrong } = await walk(page);
  expect.soft(wrong).toEqual([]);
  expect(stops).toBeGreaterThan(0);
  expect(problems).toEqual([]);
});

const signIn = async (page: Page, path: string) => {
  await page.goto(path);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  await tabTo(page, page.getByLabel("Email"));
  await page.keyboard.type("owner@demo.example");
  await tabTo(page, page.getByLabel("Password", { exact: true }), 3);
  await page.keyboard.type("right");
  await page.keyboard.press("Enter");
};

test("staff move an order along with the keyboard alone", async ({ page }) => {
  await signIn(page, "/admin/orders");
  const zoe = page
    .locator("[data-order]")
    .filter({ visible: true })
    .filter({ hasText: "#A-101" });
  await tabTo(page, zoe.getByRole("button", { name: /Mark as ready/ }));
  await page.keyboard.press("Enter");
  await expect(zoe).toContainText("Ready");
});

for (const [name, path] of [
  ["home", "/"],
  ["menu", "/menu"],
  ["contact", "/contact"],
  ["locations", "/locations"],
  ["sign in", "/sign-in"],
  ["register", "/register"],
  ["find an order", "/orders/lookup"],
])
  test(`every control on the ${name} page is reached and shows it`, async ({
    page,
  }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const { stops, wrong } = await walk(page);
    expect.soft(wrong).toEqual([]);
    expect(stops).toBeGreaterThan(3);
    expect((await walk(page, { back: true })).wrong).toEqual([]);
  });

for (const [name, path] of [
  ["Dashboard", "/admin"],
  ["Orders", "/admin/orders"],
  ["Kitchen", "/admin/orders/kitchen"],
  ["Menu", "/admin/menu"],
  ["Customers", "/admin/customers"],
  ["Rewards and promos", "/admin/promos"],
  ["Reviews", "/admin/reviews"],
  ["Reports", "/admin/reports"],
  ["Payments", "/admin/payments"],
  ["Website", "/admin/website"],
  ["Settings", "/admin/settings"],
  ["Printers", "/admin/settings?tab=printers"],
  ["Security", "/admin/settings?tab=security"],
  ["Stations", "/admin/settings?tab=stations"],
  ["Devices", "/admin/settings?tab=devices"],
  ["Activity log", "/admin/activity"],
])
  test(`every control on the admin's ${name} screen is reached and shows it`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await signIn(page, path);
    await expect(
      page.getByRole("heading", { level: 1 }).first(),
    ).not.toHaveText(/Sign in/);
    // The order screens keep a stream open, so their network is never idle.
    if (path.startsWith("/admin/orders")) {
      await expect(page.getByText("Live", { exact: true })).toBeVisible();
      await expect(
        page.locator("[data-order]").filter({ visible: true }).first(),
      ).toBeVisible();
    } else await page.waitForLoadState("networkidle");
    const { stops, wrong } = await walk(page);
    expect.soft(wrong).toEqual([]);
    expect(stops).toBeGreaterThan(3);
    expect((await walk(page, { back: true })).wrong).toEqual([]);
  });
