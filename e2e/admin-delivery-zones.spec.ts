import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

const downtown = "00000000-0000-4000-8000-000000000009";
const riverside = "00000000-0000-4000-8000-000000000010";
const signIn = async (page: Page, role: string, path: string) => {
  await page.goto(path);
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
};
const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

test("a manager adds a cheaper zone, and a guest's address gets it at checkout", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(
    page,
    "manager",
    `/admin/settings?location=${downtown}&tab=delivery`,
  );
  const zones = page.getByRole("table", { name: "Delivery zones" });
  await expect(zones.getByRole("row").nth(1)).toContainText("Zone A");
  await expect(zones.getByRole("row").nth(1)).toContainText("Up to 2 miles");
  await expect(
    page.getByText(/a guest gets the one with the lowest delivery fee/),
  ).toBeVisible();
  // No map key here: the table and the numbers still work.
  await expect(
    page.getByText(/The map is not set up on this site/),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-delivery-zones");

  await page.getByRole("button", { name: "Add a zone" }).click();
  const form = page.getByRole("form", { name: "Add a zone" });
  await expect(form.getByLabel("An area on the map")).toBeDisabled();
  await form.getByLabel("Name").fill("Zone A");
  await form.getByLabel("Distance from the location (miles)").fill("1");
  await form.getByRole("button", { name: "Save the zone" }).click();
  await expect(
    form.getByText("Another zone already has this name."),
  ).toBeVisible();
  await form.getByLabel("Name").fill("Next door");
  await form.getByLabel("Delivery fee (USD)").fill("1.50");
  await form.getByLabel("Smallest order (USD)").fill("12");
  await checkPage(page, "admin-delivery-zone-form");
  await form.getByRole("button", { name: "Save the zone" }).click();
  await expect(page.getByText("Next door is saved.")).toBeVisible();
  await expect(zones.getByRole("row")).toHaveCount(4);

  const tryIt = page.getByRole("region", { name: "Try an address" });
  await tryIt.getByLabel("Street address").fill("18 Linden Court");
  await tryIt.getByLabel("Postal code").fill("62704");
  await tryIt.getByRole("button", { name: "Check the address" }).click();
  await expect(
    tryIt.getByText(
      "A guest at this address pays a $1.50 delivery fee, with a smallest order of $12.00.",
    ),
  ).toBeVisible();
  await expect(tryIt.getByText("Next door")).toBeVisible();

  // The guest's checkout asks the same question and gets the same answer.
  const guest = await page.context().newPage();
  await guest.goto("/menu");
  await guest.getByRole("link", { name: "Add Chicken momo" }).click();
  const sheet = guest.getByRole("dialog", { name: "Chicken momo" });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await guest.goto("/cart");
  await guest.getByRole("link", { name: "Go to checkout" }).click();
  await guest.getByText("Delivery", { exact: true }).click();
  await guest.getByLabel("Street address").fill("18 Linden Court");
  await guest.getByLabel("City").fill("Springfield");
  await guest.getByLabel("State or region").fill("IL");
  await guest.getByLabel("ZIP or postal code").fill("62704");
  await guest.getByRole("button", { name: "Check this address" }).click();
  await expect(
    guest.getByText("Delivery fee $1.50. Smallest order $12.00."),
  ).toBeVisible();
  await guest.close();
  expect(problems).toEqual([]);
});

test("a zone is changed and removed, and a wider cheaper zone is pointed out", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(
    page,
    "owner",
    `/admin/settings?location=${downtown}&tab=delivery`,
  );
  await page.getByRole("button", { name: "Change Zone B" }).click();
  const form = page.getByRole("form", { name: "Change Zone B" });
  await expect(
    form.getByLabel("Distance from the location (miles)"),
  ).toHaveValue("4");
  await form.getByLabel("Delivery fee (USD)").fill("2");
  await form.getByRole("button", { name: "Save the zone" }).click();
  await expect(page.getByText("Zone B is saved.")).toBeVisible();
  await expect(
    page.getByText(/Zone B reaches further than Zone A and costs less/),
  ).toBeVisible();

  await page.getByRole("button", { name: "Remove Zone B" }).click();
  await page.getByRole("button", { name: "Remove the zone" }).click();
  await expect(page.getByText("Zone B is removed.")).toBeVisible();
  await expect(
    page.getByRole("table", { name: "Delivery zones" }).getByRole("row"),
  ).toHaveCount(2);
  expect(problems).toEqual([]);
});

test("a location that is not on the map offers to place it from its address", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(
    page,
    "owner",
    `/admin/settings?location=${riverside}&tab=delivery`,
  );
  await expect(page.getByText("Riverside is not on the map yet")).toBeVisible();
  await expect(
    page.getByText(/Delivery is switched off at Riverside/),
  ).toBeVisible();
  await expect(page.getByText(/no address can get delivery/)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-delivery-zones-empty");
  await page.getByRole("button", { name: "Place it from its address" }).click();
  await expect(page.getByText("Riverside is not on the map yet")).toHaveCount(
    0,
  );
  expect(problems).toEqual([]);
});
