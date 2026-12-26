import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

const signIn = async (page: Page, role = "owner") => {
  await page.goto("/admin/menu");
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Menu" })).toBeVisible();
};
const moved = (page: Page, region: string) =>
  page
    .getByRole("region", { name: region })
    .getByRole("button", { name: /^Move / });
const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
/** The dishes' names on the storefront's menu, top to bottom. */
const onTheMenu = async (guest: Page) => {
  await guest.reload();
  await expect(guest.getByRole("heading", { name: "Menu" })).toBeVisible();
  return guest.locator("main h3").allTextContents();
};

test("an owner adds, moves, archives and restores an item, and guests see each step", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await signIn(page);
  await expect(
    page.getByText("3 items in 2 categories · changes go live straight away"),
  ).toBeVisible();
  await expect(
    page.getByText("A change here reaches all of them."),
  ).toBeVisible();
  await expect(moved(page, "Categories")).toHaveCount(2);
  await expect(moved(page, "Items in Mains")).toHaveCount(2);
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-menu");

  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/menu");
  const before = await onTheMenu(guest);
  expect(before).not.toContain("Aloo chop");

  // Add.
  await page.getByRole("button", { name: "Add item" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("every location");
  await dialog.getByLabel("Name").fill("Aloo chop");
  await dialog.getByLabel("Price").fill("6.5");
  await dialog.getByLabel("Description").fill("Spiced potato fritters");
  await dialog.getByRole("button", { name: "Add item" }).click();
  await expect(dialog).toBeHidden();
  await expect(moved(page, "Items in Mains")).toHaveCount(3);
  await expect(page.getByText("$6.50")).toBeVisible();
  const added = await onTheMenu(guest);
  expect(added.indexOf("Aloo chop")).toBeGreaterThan(
    added.indexOf(before[0] as string),
  );
  await expect(guest.getByText("Spiced potato fritters")).toBeVisible();

  // Move it to the top with the keyboard: one save for the whole order.
  await page.getByRole("button", { name: "Move Aloo chop" }).focus();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(moved(page, "Items in Mains").first()).toHaveAccessibleName(
    "Move Aloo chop",
  );
  await expect.poll(async () => (await onTheMenu(guest))[0]).toBe("Aloo chop");
  await page.reload();
  await expect(moved(page, "Items in Mains").first()).toHaveAccessibleName(
    "Move Aloo chop",
  );

  // Move a category by dragging its handle.
  const sets = await page
    .getByRole("button", { name: "Move Sets" })
    .boundingBox();
  const mains = await page
    .getByRole("button", { name: "Move Mains" })
    .boundingBox();
  if (!sets || !mains) throw new Error("The handles are not on screen");
  await page.mouse.move(sets.x + sets.width / 2, sets.y + sets.height / 2);
  await page.mouse.down();
  await page.mouse.move(mains.x + mains.width / 2, mains.y + 4, { steps: 6 });
  await page.mouse.up();
  await expect(moved(page, "Categories").first()).toHaveAccessibleName(
    "Move Sets",
  );
  await expect
    .poll(async () => (await onTheMenu(guest))[0])
    .toBe("Thali plate");
  // The category being worked on stays open.
  await expect(
    page.getByRole("region", { name: "Items in Mains" }),
  ).toBeVisible();

  // Archive.
  await page.getByRole("button", { name: "Archive Aloo chop" }).click();
  await expect(dialog).toContainText(
    "Guests stop seeing Aloo chop straight away, for every location.",
  );
  await dialog.getByRole("button", { name: "Archive item" }).click();
  await expect(dialog).toBeHidden();
  await expect(moved(page, "Items in Mains")).toHaveCount(2);
  expect(await onTheMenu(guest)).not.toContain("Aloo chop");

  // Bring it back from the archive.
  await page.getByRole("button", { name: "Archived" }).click();
  const gone = page.getByRole("region", { name: "Archived items" });
  await expect(gone).toContainText("Yak cheese toast");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-menu-archived");
  await gone.getByRole("button", { name: "Bring back Aloo chop" }).click();
  await expect(gone).not.toContainText("Aloo chop");
  await page.getByRole("button", { name: "Items", exact: true }).click();
  await expect(moved(page, "Items in Mains").last()).toHaveAccessibleName(
    "Move Aloo chop",
  );
  expect(await onTheMenu(guest)).toContain("Aloo chop");
  expect(problems).toEqual([]);
});

test("a manager reads the shared menu and changes only their location's own", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await signIn(page, "manager");
  await expect(page.getByText(/Only an owner changes it/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Move / })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add item" })).toHaveCount(0);

  await page.getByRole("button", { name: "Downtown only" }).click();
  await expect(
    page.getByText("A change here reaches no other location."),
  ).toBeVisible();
  await expect(page.getByText("No categories on this menu yet.")).toBeVisible();
  await page.getByRole("button", { name: "Add category" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Downtown only");
  await dialog.getByLabel("Name").fill("Patio plates");
  await dialog.getByRole("button", { name: "Add category" }).click();
  await expect(
    page.getByRole("heading", { name: "Patio plates" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Add item" }).click();
  await dialog.getByLabel("Name").fill("Patio chaat");
  await dialog.getByLabel("Price").fill("7");
  await dialog.getByRole("button", { name: "Add item" }).click();
  await expect(page.getByText("$7.00")).toBeVisible();
  expect(await fits(page)).toBe(true);

  // Search finds it, and says which category it is in.
  await page.getByRole("searchbox", { name: "Search the menu" }).fill("chaat");
  await expect(
    page.getByRole("region", { name: "Search results" }),
  ).toContainText("In Patio plates");

  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/menu");
  expect(await onTheMenu(guest)).toContain("Patio chaat");
  expect(problems).toEqual([]);
});

test("staff do not get the menu screen", async ({ page }) => {
  await page.goto("/admin/menu");
  await page.getByLabel("Email").fill("staff@demo.example");
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByText("This screen is not for your role"),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Menu" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add category" })).toHaveCount(
    0,
  );
});
