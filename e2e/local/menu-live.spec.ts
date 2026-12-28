import { expect, test } from "@playwright/test";
import { checkPage, watch } from "../check-page";
import { openAllDay, setCashOnPickup } from "./backend";

let undo: (() => Promise<unknown>)[] = [];
test.afterEach(async () => {
  for (const step of undo.reverse()) await step();
  undo = [];
});

test("a guest browses the demo restaurant's real menu", async ({
  page,
  request,
}) => {
  const locations = await (await request.get("/api/v1/locations")).json();
  const location = await (
    await request.get(`/api/v1/locations/${locations.content[0].id}`)
  ).json();
  const menu = await (
    await request.get(`/api/v1/locations/${location.id}/menu`)
  ).json();
  const categories: {
    name: string;
    items?: { name: string; price: string }[];
  }[] = menu.categories.filter(
    (category: { items?: unknown[] }) => category.items?.length,
  );
  const dishes = categories.flatMap((category) => category.items ?? []);

  const problems = watch(page);
  await page.goto("/menu");
  await expect(
    page.locator("[data-category]").getByRole("heading", { level: 2 }),
  ).toHaveText(categories.map((category) => category.name));
  await expect(page.getByRole("heading", { level: 3 })).toHaveCount(
    dishes.length,
  );
  // The location's own price, shown as money.
  const first = dishes[0];
  const price = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: location.currency,
  }).format(Number(first.price));
  await expect(
    page.getByRole("listitem").filter({ hasText: first.name }).first(),
  ).toContainText(price);

  await page
    .getByRole("searchbox", { name: "Search the menu" })
    .fill(first.name);
  await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText(
    first.name,
  );
  await checkPage(page, "menu-demo");
  expect(problems).toEqual([]);
});

test("a dish opens in its sheet with the backend's own price, and goes in the cart", async ({
  page,
  request,
}) => {
  const locations = await (await request.get("/api/v1/locations")).json();
  const location = await (
    await request.get(`/api/v1/locations/${locations.content[0].id}`)
  ).json();
  const menu = await (
    await request.get(`/api/v1/locations/${location.id}/menu`)
  ).json();
  const dish = menu.categories
    .flatMap((category: { items?: object[] }) => category.items ?? [])
    .find((item: { available: boolean }) => item.available);
  // A location that is closed, or that takes no kind of payment, shows its
  // menu to read only.
  const cashWas = await setCashOnPickup(request, location.id, true);
  undo.push(() => setCashOnPickup(request, location.id, cashWas));
  undo.push(await openAllDay(request, location.id));
  await page.goto(`/menu?item=${dish.id}`);
  const sheet = page.getByRole("dialog", { name: dish.name });
  // What the backend answers the page for two of them.
  const answered = page.waitForResponse(
    (response) =>
      response.url().includes("/cart-check") &&
      response.request().postDataJSON().lines[0].quantity === 2,
  );
  await sheet.getByRole("button", { name: "One more" }).click();
  const check = await answered;
  expect(check.status()).toBe(200);
  const { amount, currency } = (await check.json()).lines[0].lineTotal;
  const two = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(amount);
  await expect(
    sheet.getByRole("button", { name: /Add to order/ }),
  ).toContainText(two);
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  const lines = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? "{}").lines,
    `dishpatch.cart.${location.id}`,
  );
  expect(lines).toMatchObject([{ itemId: dish.id, quantity: 2 }]);
});
