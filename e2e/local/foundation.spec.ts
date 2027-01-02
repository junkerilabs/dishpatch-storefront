import { expect, test } from "@playwright/test";
import { besideBoard, boardsDir } from "../boards";
import { checkPage, watch } from "../check-page";
import {
  accounts,
  cancelOrder,
  openAllDay,
  password,
  pressSignIn,
  setCashOnPickup,
} from "./backend";

// What the test placed and changed, to undo afterwards.
const placed: string[] = [];
let cashWas: { locationId: string; on: boolean } | undefined;
let closeAgain: (() => Promise<void>) | undefined;
test.afterEach(async ({ request }) => {
  await closeAgain?.();
  closeAgain = undefined;
  for (const id of placed.splice(0)) await cancelOrder(request, id);
  if (cashWas) await setCashOnPickup(request, cashWas.locationId, cashWas.on);
  cashWas = undefined;
});

test("the storefront lists the demo restaurant's real menu", async ({
  page,
  request,
  browser,
}) => {
  const problems = watch(page);
  // What the backend says, to compare the page with.
  const config = await (await request.get("/api/v1/client-config")).json();
  const [location] = (await (await request.get("/api/v1/locations")).json())
    .content;
  const menu = await (
    await request.get(`/api/v1/locations/${location.id}/menu`)
  ).json();
  const items = menu.categories.flatMap(
    (category: { items: { name: string }[] }) => category.items,
  );
  expect(items.length).toBeGreaterThan(0);

  await page.goto("/order-proof");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(config.name);
  for (const category of menu.categories)
    await expect(
      page.getByRole("heading", { name: category.name }),
    ).toBeVisible();
  for (const item of items)
    await expect(
      page.getByText(item.name, { exact: false }).first(),
    ).toBeVisible();
  await checkPage(page, "storefront-home");
  if (boardsDir()) await besideBoard(browser, page, "ThemeHimal", "home");
  expect(problems).toEqual([]);
});

test("a guest places an order, and the owner signs in and sees it", async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(180_000);
  const guest = `E2E ${test.info().project.name} ${Date.now()}`;
  const [location] = (await (await request.get("/api/v1/locations")).json())
    .content;
  cashWas = {
    locationId: location.id,
    on: await setCashOnPickup(request, location.id, true),
  };
  // So the test passes at any hour, not only while the restaurant is open.
  closeAgain = await openAllDay(request, location.id);

  await page.goto("/order-proof");
  await page.getByRole("button", { name: /^Add / }).first().click();
  await expect(page.locator("output")).toContainText("$");
  await page.getByLabel("Name").fill(guest);
  await page
    .getByLabel("Email", { exact: true })
    .fill("e2e-guest@demo.example");
  await page.getByLabel("Phone").fill("+12175550123");
  const order = page.waitForResponse(
    (response) =>
      response.url().endsWith("/orders") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Place order" }).click();
  const response = await order;
  expect(response.status(), await response.text()).toBe(201);
  const { id, orderNumber } = await response.json();
  placed.push(id);
  await expect(page.getByRole("status")).toContainText(orderNumber);

  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.owner);
  await page.getByLabel("Password").fill(password);
  await pressSignIn(page);
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
  await expect(
    page.locator("[data-order]").filter({ visible: true, hasText: guest }),
  ).toContainText(orderNumber);
  await checkPage(page, "admin-orders");
  if (boardsDir())
    await besideBoard(browser, page, "AdminOrders", "admin-orders");

  // The order's own page, read from the real backend.
  await page
    .locator("[data-order]")
    .filter({ visible: true, hasText: guest })
    .getByRole("link", { name: `#${orderNumber}` })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: `Order #${orderNumber}` }),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "Guest" })).toContainText(
    guest,
  );
  await expect(page.getByRole("region", { name: "Printing" })).toContainText(
    /Nothing was printed|Last print|could not be loaded/,
  );
  await checkPage(page, "admin-order");
  if (boardsDir())
    await besideBoard(browser, page, "AdminOrder", "admin-order");
  await page.getByRole("link", { name: "← All orders" }).click();
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();

  // Signed in means signed in after a reload too, with the real cookie.
  await page.reload();
  await expect(
    page.locator("[data-order]").filter({ visible: true, hasText: guest }),
  ).toBeVisible();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("a guest account is refused at the admin", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.customer);
  await page.getByLabel("Password").fill(password);
  await pressSignIn(page);
  await expect(
    page.getByRole("heading", { name: "This page is for restaurant staff" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Orders" })).toHaveCount(0);
});

// The backend allows only a few sign-ins a minute from one address, so the
// sign-in tests below run at desktop size only.
for (const role of ["owner", "manager", "staff"] as const)
  test(`the seeded ${role} signs in to the admin`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "sign-ins are limited per minute");
    test.setTimeout(150_000);
    const problems = watch(page);
    await page.goto("/admin/orders");
    await expect(
      page.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible();
    await page.getByLabel("Email").fill(accounts[role]);
    await page.getByLabel("Password").fill(password);
    await pressSignIn(page);
    await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
    expect(problems).toEqual([]);
  });

// A wrong password is not tried here. After three from one address the
// backend asks every sign-in from that address for its bot check, for 15
// minutes, which would fail the tests after this one. The mock backend's
// tests cover the message.

test("an address that is no restaurant answers 404", async ({ page }) => {
  const response = await page.goto("http://nobody.localhost:3200/");
  expect(response?.status()).toBe(404);
});
