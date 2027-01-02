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
    page.getByText(/If zones overlap, guests pay the lowest delivery fee/),
  ).toBeVisible();
  // No map key here: the table and the numbers still work.
  await expect(
    page.getByText(
      /The map isn’t available\. You can still add zones by radius\./,
    ),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-delivery-zones");

  await page.getByRole("button", { name: "Add zone" }).click();
  const form = page.getByRole("form", { name: "Add zone" });
  await expect(form.getByLabel("Drawn area")).toBeDisabled();
  await form.getByLabel("Name").fill("Zone A");
  await form.getByLabel("Radius (miles)").fill("1");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByText("Another zone has this name.")).toBeVisible();
  await form.getByLabel("Name").fill("Next door");
  await form.getByLabel("Delivery fee (USD)").fill("1.50");
  await form.getByLabel("Minimum order amount (USD)").fill("12");
  await checkPage(page, "admin-delivery-zone-form");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Next door saved.")).toBeVisible();
  await expect(zones.getByRole("row")).toHaveCount(4);

  const tryIt = page.getByRole("region", { name: "Check an address" });
  await tryIt.getByLabel("Street address").fill("18 Linden Court");
  await tryIt.getByLabel("ZIP code").fill("62704");
  await tryIt.getByRole("button", { name: "Check address" }).click();
  await expect(
    tryIt.getByText("Delivery fee $1.50, minimum order $12.00"),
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
  await guest.getByLabel("State").fill("IL");
  await guest.getByLabel("ZIP code").fill("62704");
  await guest.getByRole("button", { name: "Check address" }).click();
  await expect(
    guest.getByText("Delivery fee $1.50. Minimum order $12.00."),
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
  await page.getByRole("button", { name: "Edit Zone B" }).click();
  const form = page.getByRole("form", { name: "Edit Zone B" });
  await expect(form.getByLabel("Radius (miles)")).toHaveValue("4");
  await form.getByLabel("Delivery fee (USD)").fill("2");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Zone B saved.")).toBeVisible();
  await expect(
    page.getByText(/Zone B covers Zone A and costs less/),
  ).toBeVisible();

  await page.getByRole("button", { name: "Remove Zone B" }).click();
  await page.getByRole("button", { name: "Remove zone" }).click();
  await expect(page.getByText("Zone B removed.")).toBeVisible();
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
  await expect(page.getByText("This location isn’t on the map")).toBeVisible();
  await expect(
    page.getByText(/Delivery is off at this location/),
  ).toBeVisible();
  await expect(page.getByText(/^No delivery zones yet\./)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-delivery-zones-empty");
  await page.getByRole("button", { name: "Add to map" }).click();
  await expect(page.getByText("This location isn’t on the map")).toHaveCount(0);
  expect(problems).toEqual([]);
});
