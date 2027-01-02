import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

// KAN-385: a location's kitchen stations and paired devices, against the
// stand-in backend. e2e/local/kitchen-setup-live.spec.ts does the same with
// the real one.
const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

const downtown = "00000000-0000-4000-8000-000000000009";
const signIn = async (page: Page, role: string, tab: string) => {
  await page.goto(`/admin/settings?location=${downtown}&tab=${tab}`);
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
};
const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

test("a manager sets up the kitchen with the keyboard alone", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "manager", "stations");
  const stations = page.getByRole("list", { name: "Stations", exact: true });
  const add = page.getByRole("button", { name: "Add a station" });
  for (const name of ["Grill", "Wok", "Drinks"]) {
    await add.focus();
    await page.keyboard.press("Enter");
    const box = page.getByRole("textbox", { name: "Name" });
    await expect(box).toBeFocused();
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("button", { name: `Move ${name}` }),
    ).toBeVisible();
    await expect(add).toBeFocused();
  }

  // Each category goes to a station, and the next one is ready.
  const left = page.getByRole("region", { name: "Items with no station" });
  const choose = left.getByRole("combobox");
  for (let rows = await choose.count(); rows > 0; rows--) {
    await choose.first().focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("option", { name: "Grill" })).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(choose).toHaveCount(rows - 1);
    await expect(
      rows > 1 ? choose.first() : left.getByRole("heading"),
    ).toBeFocused();
  }
  await expect(left).toContainText("Every item on the menu has a station.");

  const saved = page.waitForResponse(
    (response) => response.request().method() === "PUT",
  );
  await page.getByRole("button", { name: "Move Drinks" }).focus();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByText("Drinks moved to 2 of 3.")).toBeAttached();
  await expect(page.getByRole("button", { name: "Move Drinks" })).toBeFocused();
  await saved;
  await page.reload();
  await expect(stations.getByRole("listitem").nth(1)).toContainText("Drinks");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-stations");
  expect(problems).toEqual([]);
});

test("a manager colors the comments on kitchen tickets", async ({ page }) => {
  const problems = watch(page);
  await signIn(page, "manager", "stations");
  const card = page.getByRole("region", { name: "Colors of comments" });
  await card.getByRole("button", { name: /^Add Mild/ }).click();
  await card.getByLabel("All comments").selectOption("Purple");
  await card.getByLabel("Its color").selectOption("Teal");
  await card.getByLabel("Another word").fill("Crispy");
  await card.getByLabel("Another word").press("Enter");
  await expect(card.getByRole("listitem")).toHaveCount(5);
  await checkPage(page, "admin-comment-colors");
  await card.getByRole("button", { name: /^Save/ }).click();
  await expect(card.getByText(/^Saved\./)).toBeVisible();

  await page.reload();
  await expect(card.getByLabel("All comments")).toHaveValue("PURPLE");
  await expect(card.getByLabel("Color of crispy")).toHaveValue("TEAL");
  expect(await fits(page)).toBe(true);
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await fits(page)).toBe(true);
  expect(problems).toEqual([]);
});

test("a manager unpairs a kitchen screen", async ({ page }) => {
  const problems = watch(page);
  await signIn(page, "manager", "devices");
  const steamer = page.getByRole("row").filter({ hasText: "Steamer" });
  await expect(steamer).toContainText("Kitchen screen");
  await expect(steamer).toContainText("Yesterday");
  await expect(page.getByText("2 of 3 devices")).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-devices");
  await page.getByRole("button", { name: "Unpair Steamer" }).click();
  await page
    .getByRole("dialog", { name: "Unpair Steamer?" })
    .getByRole("button", { name: "Unpair" })
    .click();
  await expect(steamer).toHaveCount(0);
  await expect(page.getByText("Front counter")).toBeVisible();
  expect(problems).toEqual([]);
});

test("a manager lets the tills show who is calling", async ({ page }) => {
  const problems = watch(page);
  await signIn(page, "manager", "devices");
  const callers = page.getByRole("switch", {
    name: "Show who is calling on the tills",
  });
  await expect(callers).toHaveAttribute("aria-checked", "false");
  await callers.click();
  await expect(page.getByText(/^Caller ID is on/)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-devices-caller-id");
  await page.reload();
  await expect(callers).toHaveAttribute("aria-checked", "true");
  await callers.click();
  await expect(page.getByText(/^Caller ID is off\./)).toBeVisible();
  expect(problems).toEqual([]);
});

test("a manager makes a code to pair a kitchen screen with", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "manager", "devices");
  await page.getByRole("button", { name: "Pair a device" }).click();
  await page.getByRole("radio", { name: "Kitchen screen" }).check();
  await page.getByLabel("Name").fill("Wok line");
  await checkPage(page, "admin-devices-pair");
  await page.getByRole("button", { name: "Generate code" }).click();
  const shown = page.getByRole("dialog", { name: "Type this on Wok line" });
  await expect(shown).toContainText("K7QPM-4MXDT");
  await checkPage(page, "admin-devices-code");
  await shown.getByRole("button", { name: "Done" }).click();
  await expect(shown).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("staff are told the kitchen's setup is not theirs", async ({ page }) => {
  await signIn(page, "staff", "stations");
  await expect(
    page.getByText("This screen is not for your role"),
  ).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
});
