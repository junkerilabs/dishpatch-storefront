import { expect, test } from "@playwright/test";
import { besideBoard, boardsDir } from "./boards";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

test("a restaurant with one location has no picker", async ({ page }) => {
  await page.goto("http://lotus.localhost:3100/menu");
  await expect(page.getByRole("link", { name: "Change location" })).toHaveCount(
    0,
  );
  await page.goto("http://lotus.localhost:3100/locations");
  await expect(page).toHaveURL(/\/menu$/);
});

test("a guest with a full cart changes location and it is remembered", async ({
  page,
  context,
  browser,
}) => {
  const problems = watch(page);
  await page.goto("/menu");
  await page.getByRole("link", { name: "Add Chicken momo" }).click();
  const sheet = page.getByRole("dialog", { name: "Chicken momo" });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();

  await page.getByRole("link", { name: "Change location" }).click();
  const picker = page.getByRole("form", { name: "Choose a location" });
  await expect(picker).toContainText("2 Namche Kitchen locations");
  const rows = picker.locator("[data-location]");
  await expect(rows).toHaveText([
    /Downtown.*Open now/,
    /Riverside.*Closed · opens/,
  ]);
  // The one in use is picked, and nothing asked for the guest's position.
  await expect(picker.getByRole("radio", { name: /Downtown/ })).toBeChecked();
  await expect(picker.getByText(/ mi$/)).toHaveCount(0);

  // Typing narrows the list to what matches.
  const find = picker.getByRole("searchbox", {
    name: "Find the nearest Namche Kitchen",
  });
  await find.fill("river");
  await expect(rows).toHaveText([/Riverside/]);
  await expect(picker).toContainText("1 Namche Kitchen location");
  await find.fill("nowhere at all");
  await expect(picker).toContainText("No location matches that.");
  await find.fill("");
  await expect(rows).toHaveCount(2);

  // Only on the button: the position, and the nearest first.
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 39.86, longitude: -89.6 });
  await picker.getByRole("button", { name: "Find the nearest to me" }).click();
  await expect(rows.first()).toContainText("Riverside");
  await expect(rows.first()).toContainText(/0\.\d mi/);
  await expect(picker).toContainText("nearest first");

  // A full cart: the guest is told what happens to it.
  await picker.getByRole("radio", { name: /Riverside/ }).check();
  await expect(picker.getByRole("status").last()).toContainText(
    "Your order from Downtown has 1 dish. It stays with Downtown",
  );
  await picker.getByLabel("Remember this location for next time").check();
  await checkPage(page, "guest-locations");
  if (boardsDir())
    await besideBoard(browser, page, "ThemeHimalLocate", "locate");
  await picker.getByRole("button", { name: "Order from Riverside" }).click();

  // The chosen location's own menu, and an empty order there.
  await expect(page).toHaveURL(/\/menu$/);
  await expect(page.getByText("Riverside dal bhat").first()).toBeVisible();
  await expect(page.getByText("Chicken momo")).toHaveCount(0);
  await expect(page.getByText(/Closed · opens/).first()).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Cart, 0 items/ }).first(),
  ).toBeVisible();
  // Remembered beyond this visit.
  const kept = (await context.cookies()).find(
    (cookie) => cookie.name === "dp_location",
  );
  expect(kept?.expires).toBeGreaterThan(Date.now() / 1000 + 86_400 * 300);

  // Back at Downtown the order is as it was left.
  await page.goto("/locations");
  await picker.getByRole("radio", { name: /Downtown/ }).check();
  await picker.getByRole("button", { name: "Order from Downtown" }).click();
  await expect(page.getByText("Chicken momo").first()).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Cart, 1 item/ }).first(),
  ).toBeVisible();
  expect(problems).toEqual([]);
});
