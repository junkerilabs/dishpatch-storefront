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
/** Handles to move rows with stand in the lists from here on. */
const changeOrder = async (page: Page) => {
  await expect(
    page.getByRole("button", { name: "More for Mains" }),
  ).toBeVisible();
  const link = page.getByRole("button", { name: "Reorder" });
  // A phone has it behind the category's small menu.
  if (await link.isVisible()) return link.click();
  await more(page, "Mains", "Reorder");
};
const more = async (page: Page, name: string, action: string) => {
  await page.getByRole("button", { name: `More for ${name}` }).click();
  await page.getByRole("menuitem", { name: action }).click();
};
/** Archives a dish: from its row, or from its editor on a phone. */
const archive = async (page: Page, name: string) => {
  await expect(page.getByRole("link", { name })).toBeVisible();
  const button = page.getByRole("button", { name: `More for ${name}` });
  if (await button.isVisible()) return more(page, name, "Archive");
  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: "Archive item" }).click();
};
const moved = (page: Page, region: string) =>
  page
    .getByRole("region", { name: region })
    .getByRole("button", { name: /^Move / });
/** From the item editor back to the list, by the breadcrumb. */
const toMenu = (page: Page) =>
  page
    .getByRole("navigation", { name: "Breadcrumb" })
    .getByRole("link", { name: "Menu" })
    .click();
/** Adds an item through the editor and comes back to the list. */
const addItem = async (
  page: Page,
  name: string,
  price: string,
  reach: string,
) => {
  await page.getByRole("link", { name: "Create item" }).click();
  await expect(
    page.getByRole("heading", { name: "Create item" }),
  ).toBeVisible();
  await expect(
    page.getByRole("main").getByText(reach, { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Price").fill(price);
  await page.getByLabel("Description").fill("Spiced potato fritters");
  await page.getByRole("button", { name: "Save item" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await toMenu(page);
  await expect(page.getByRole("heading", { name: "Menu" })).toBeVisible();
};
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
    page.getByRole("button", { name: /^All items\W+3 items$/ }),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-menu");
  await changeOrder(page);
  await expect(moved(page, "Categories")).toHaveCount(2);
  await expect(moved(page, "Items in Mains")).toHaveCount(2);
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-menu-order");
  await page.getByRole("button", { name: "Done" }).click();

  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/menu");
  const before = await onTheMenu(guest);
  expect(before).not.toContain("Aloo chop");

  // Add.
  await addItem(page, "Aloo chop", "6.5", "All locations");
  const dialog = page.getByRole("dialog");
  await changeOrder(page);
  await expect(moved(page, "Items in Mains")).toHaveCount(3);
  await expect(page.getByText("$6.50", { exact: true })).toBeVisible();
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
  await changeOrder(page);
  await expect(moved(page, "Items in Mains").first()).toHaveAccessibleName(
    "Move Aloo chop",
  );

  // Move a category by dragging its handle.
  await page
    .getByRole("button", { name: "Move Sets" })
    .scrollIntoViewIfNeeded();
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
  await page.getByRole("button", { name: "Done" }).click();
  await archive(page, "Aloo chop");
  await expect(dialog).toContainText(/Removes Aloo chop from the menu/);
  await dialog.getByRole("button", { name: "Archive item" }).click();
  await expect(dialog).toBeHidden();
  const mainsList = page.getByRole("region", { name: "Items in Mains" });
  await expect(mainsList).toBeVisible();
  await expect(mainsList).not.toContainText("Aloo chop");
  expect(await onTheMenu(guest)).not.toContain("Aloo chop");

  // Bring it back from the archive.
  await page.getByRole("button", { name: "Archived" }).click();
  const gone = page.getByRole("region", { name: "Archived items" });
  await expect(gone).toContainText("Yak cheese toast");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-menu-archived");
  await gone.getByRole("button", { name: "Restore Aloo chop" }).click();
  await expect(gone).not.toContainText("Aloo chop");
  await page.getByRole("button", { name: "Items", exact: true }).click();
  await changeOrder(page);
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
  await expect(page.getByText(/Only an owner can edit the menu/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^More for / })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Create item" })).toHaveCount(0);

  await page.getByRole("button", { name: "Downtown only" }).click();
  await expect(page.getByText("No categories yet.")).toBeVisible();
  await page.getByRole("button", { name: "Create category" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Downtown only");
  await dialog.getByLabel("Name").fill("Patio plates");
  await dialog.getByRole("button", { name: "Create category" }).click();
  await expect(
    page.getByRole("heading", { name: "Patio plates" }),
  ).toBeVisible();
  await addItem(page, "Patio chaat", "7", "Downtown only");
  await page.getByRole("button", { name: "Downtown only" }).click();
  await expect(page.getByText("$7.00", { exact: true })).toBeVisible();
  expect(await fits(page)).toBe(true);

  // Search finds it, and says which category it is in.
  await page.getByRole("searchbox", { name: "Search menu" }).fill("chaat");
  await expect(
    page.getByRole("region", { name: "Search results" }),
  ).toContainText("In Patio plates");

  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/menu");
  expect(await onTheMenu(guest)).toContain("Patio chaat");
  expect(problems).toEqual([]);
});

// A real picture, one pixel wide: the page reads its size before sending it.
test("an owner gives a category and one of its dishes a look on kitchen tickets", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page);
  await page.getByRole("button", { name: "Edit category" }).click();
  const dialog = page.getByRole("dialog");
  // The choices are radio buttons, so the arrows work too.
  await dialog.getByRole("radio", { name: "Flame" }).press("Space");
  await dialog.getByRole("radio", { name: "Red" }).press("ArrowRight");
  await expect(dialog.getByRole("radio", { name: "Orange" })).toBeChecked();
  await checkPage(page, "admin-category-look");
  expect(await fits(page)).toBe(true);
  await dialog.getByRole("button", { name: "Save category" }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByRole("link", { name: "Chicken momo" }).click();
  const card = page.getByRole("region", { name: "Kitchen tickets" });
  const follows = card.getByRole("radio", { name: "Same as Mains" });
  await expect(follows.first()).toBeChecked();
  await card.getByText("Green", { exact: true }).click();
  await checkPage(page, "admin-item-look");
  await page.getByRole("button", { name: "Save item" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(card.getByRole("radio", { name: "Green" })).toBeChecked();
  await expect(follows.first()).toBeChecked();
  expect(await fits(page)).toBe(true);
  expect(problems).toEqual([]);
});

const onePixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGM4UWHzHwAGBAJ87l7R9AAAAABJRU5ErkJggg==",
  "base64",
);
const servePhotos = (page: Page) =>
  page.route("https://photos.test/**", (route) =>
    route.fulfill({ contentType: "image/png", body: onePixel }),
  );

test("an owner adds a dish with a photo, labels and options, and a guest orders it", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const problems = watch(page);
  await servePhotos(page);
  await signIn(page);
  await page.getByRole("link", { name: "Create item" }).click();
  await expect(
    page.getByRole("heading", { name: "Create item" }),
  ).toBeVisible();
  await expect(
    page.getByRole("main").getByText("All locations", { exact: true }),
  ).toBeVisible();

  // A file that is not a picture is refused with the reason.
  await page.getByLabel("Photo file").setInputFiles({
    name: "menu.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("not a picture"),
  });
  await expect(page.getByText("Use a JPG, PNG, or WebP image.")).toBeVisible();

  await page.getByLabel("Name").fill("Aloo chop");
  await page.getByLabel("Description").fill("Spiced potato fritters");
  await page.getByLabel("Price").fill("6.5");
  await expect(page.getByLabel("Category")).toHaveValue(/.+/);
  await page.getByLabel("Labels").fill("Vegan");
  await page.getByRole("button", { name: "Add label" }).click();
  await page.getByRole("checkbox", { name: "Extras" }).check();
  await page.getByLabel("Photo file").setInputFiles({
    name: "aloo.png",
    mimeType: "image/png",
    buffer: onePixel,
  });
  await expect(page.getByRole("img", { name: "Aloo chop" })).toBeVisible();

  // The preview is the storefront's own card, in its theme.
  const frame = page.locator('iframe[title="Item preview"]');
  // Safari's engine draws a frame only once it is on the screen.
  await frame.scrollIntoViewIfNeeded();
  const preview = frame.contentFrame();
  await expect(
    preview.getByRole("heading", { name: "Aloo chop" }),
  ).toBeVisible();
  await expect(preview.getByText("$6.50")).toBeVisible();
  await expect(preview.getByText("Vegan")).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-item-new");

  await page.getByRole("button", { name: "Save item" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Aloo chop" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Change photo" }),
  ).toBeVisible();
  await expect(page.getByRole("img", { name: "Aloo chop" })).toHaveAttribute(
    "src",
    /^https:\/\/photos\.test\/upload-/,
  );
  await expect(page).toHaveURL(/\/admin\/menu\/items\/[0-9a-f-]+\?/);

  // A guest finds it with its photo, chooses an extra and orders it.
  const guest = await (await browser.newContext()).newPage();
  await servePhotos(guest);
  await guest.goto("/menu");
  const card = guest.locator("li", {
    has: guest.getByRole("heading", { name: "Aloo chop" }),
  });
  await expect(card.last()).toContainText("$6.50");
  await expect(card.last()).toContainText("Vegan");
  await expect(card.last().locator("img")).toHaveAttribute(
    "src",
    /photos\.test\/upload-/,
  );
  await guest
    .getByRole("link", { name: "Choose options for Aloo chop" })
    .click();
  const sheet = guest.getByRole("dialog", { name: "Aloo chop" });
  await expect(sheet.getByText("Extras")).toBeVisible();
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await guest.goto("/cart");
  await expect(guest.getByText("Aloo chop").first()).toBeVisible();
  await expect(guest.getByText("$6.50").first()).toBeVisible();
  await guest.getByRole("link", { name: "Go to checkout" }).click();
  await guest.getByLabel("Full name").fill("Asha Rai");
  await guest.getByLabel("Email", { exact: true }).fill("asha@example.test");
  await guest.getByLabel("Mobile number").fill("+12175550123");
  const placed = async () =>
    (
      await (
        await guest.request.get("http://localhost:4010/test/orders-placed")
      ).json()
    ).count;
  const before = await placed();
  await guest.getByRole("button", { name: /Place pickup order/ }).click();
  await expect.poll(placed).toBe(before + 1);

  // Back in the editor: change the price; the list shows it.
  await page.getByLabel("Price", { exact: true }).fill("7");
  await page.getByRole("button", { name: "Save item" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await toMenu(page);
  await expect(page.getByText("$7.00", { exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});

test("the editor says so when the site has no picture storage, and still saves", async ({
  page,
  request,
}) => {
  await request.post("http://localhost:4010/test/no-picture-storage");
  await signIn(page);
  await page.getByRole("link", { name: "Chicken momo", exact: true }).click();
  await expect(page.getByLabel("Name")).toHaveValue("Chicken momo");
  await page.getByLabel("Photo file").setInputFiles({
    name: "momo.png",
    mimeType: "image/png",
    buffer: onePixel,
  });
  await expect(
    page.getByText(/Image uploads aren’t set up on this site yet/),
  ).toBeVisible();
  await page.getByLabel("Description").fill("Steamed, with tomato achar");
  await page.getByRole("button", { name: "Save item" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-item");
});

test("an owner makes an modifier set, offers it on a dish, and a guest picks from it", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const problems = watch(page);
  await signIn(page);
  await page.getByRole("button", { name: "Modifiers" }).click();
  await expect(page.getByRole("region", { name: "Curry" })).toContainText(
    "Choose 1",
  );
  await expect(page.getByRole("region", { name: "Extras" })).toContainText(
    "Up to 2",
  );

  await page.getByRole("button", { name: "Create modifier set" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("For all locations.");
  await dialog.getByLabel("Name").fill("Choose your broth");
  // Rules that cannot be met are refused, in words.
  await dialog.getByLabel("Minimum modifiers").fill("3");
  await dialog.getByLabel("Maximum modifiers").fill("3");
  await dialog.getByLabel("Modifier 1", { exact: true }).fill("Jhol");
  await dialog.getByLabel("Modifier 2", { exact: true }).fill("Clear");
  await dialog.getByLabel("Extra price for modifier 2").fill("1.5");
  await dialog.getByRole("button", { name: "Create modifier set" }).click();
  await expect(dialog).toContainText(
    "The minimum is 3, but the set has 2 modifiers.",
  );
  await dialog.getByLabel("Minimum modifiers").fill("1");
  await dialog.getByLabel("Maximum modifiers").fill("1");
  await dialog.getByRole("button", { name: "Create modifier set" }).click();
  await expect(dialog).toBeHidden();
  const broth = page.getByRole("region", { name: "Choose your broth" });
  await expect(broth).toContainText("Required");
  await expect(broth).toContainText("Choose 1");
  await expect(broth).toContainText("Clear +$1.50");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-menu-option-groups");

  // Offer it on a dish, from the dish's own page.
  await page.getByRole("button", { name: "Items", exact: true }).click();
  await page.getByRole("link", { name: "Chicken momo", exact: true }).click();
  await page.getByRole("checkbox", { name: "Choose your broth" }).check();
  await page.getByRole("button", { name: "Save item" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();

  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/menu");
  await guest
    .getByRole("link", { name: "Choose options for Chicken momo" })
    .click();
  const sheet = guest.getByRole("dialog", { name: "Chicken momo" });
  await expect(sheet.getByText("Choose your broth")).toBeVisible();
  await expect(sheet.getByLabel(/Jhol/)).toBeEnabled();
  await sheet.getByLabel(/Clear/).check();
  await expect(sheet.getByText("+$1.50")).toBeVisible();

  // Sold out at this location only: the guest can no longer pick it.
  await page.getByRole("link", { name: "Manage modifiers" }).click();
  await broth
    .getByRole("button", { name: "Mark as sold out at Downtown for Clear" })
    .click();
  await expect(broth).toContainText("Sold out at Downtown");
  // The dish's sheet has its own address, so it is open again after a reload.
  await guest.reload();
  await expect(sheet.getByLabel(/Clear/)).toBeDisabled();
  await expect(sheet.getByLabel(/Jhol/)).toBeEnabled();

  // Archive the group: the dish stops offering it.
  await broth
    .getByRole("button", { name: "Archive Choose your broth" })
    .click();
  await dialog.getByRole("button", { name: "Archive modifier set" }).click();
  await expect(broth).toHaveCount(0);
  await page.getByRole("button", { name: "Archived" }).click();
  await expect(
    page.getByRole("region", { name: "Archived modifier sets" }),
  ).toContainText("Choose your broth");
  await guest.goto("/menu");
  await expect(
    guest.getByRole("link", { name: "Add Chicken momo" }),
  ).toBeVisible();
  expect(problems).toEqual([]);
});

test("the kitchen marks a dish sold out from the list, and a location gets its own price", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const problems = watch(page);
  await signIn(page, "manager");
  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/menu");
  await expect(
    guest.getByRole("link", { name: "Add Chicken momo" }),
  ).toBeVisible();

  // One press from the list, for this location, until it next opens.
  const stock = page.getByRole("switch", {
    name: "Chicken momo in stock at Downtown",
  });
  await expect(stock).toBeChecked();
  await stock.click();
  await expect(stock).not.toBeChecked();
  await expect(
    page.getByRole("region", { name: "Items in Mains" }),
  ).toContainText(/Sold out( until \w{3} \d+:\d\d\s[AP]M)? at Downtown/);
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-menu-sold-out");
  await guest.reload();
  await expect(guest.getByLabel("Sold out: Chicken momo")).toBeVisible();
  await expect(
    guest.getByRole("link", { name: "Add Chicken momo" }),
  ).toHaveCount(0);

  // Undoing it takes one press.
  await stock.click();
  await expect(stock).toBeChecked();
  await guest.reload();
  await expect(
    guest.getByRole("link", { name: "Add Chicken momo" }),
  ).toBeVisible();

  // The location's own price, from the item's page, and back again.
  await page.getByRole("link", { name: "Chicken momo", exact: true }).click();
  const sold = page.getByRole("region", { name: "Availability" });
  await sold.getByLabel("Price at Downtown").fill("13.25");
  await sold.getByRole("button", { name: "Set price at Downtown" }).click();
  await expect(sold).toContainText("$13.25 (location price)");
  expect(await fits(page)).toBe(true);
  await guest.reload();
  await expect(guest.getByText("$13.25").first()).toBeVisible();
  await sold
    .getByRole("button", { name: "Use menu price at Downtown" })
    .click();
  await expect(sold).not.toContainText("location price");
  await guest.reload();
  await expect(guest.getByText("$12.50").first()).toBeVisible();

  // Hidden at this location: guests do not see it at all.
  await sold.getByLabel("Stock at Downtown").selectOption("hidden");
  await expect(sold).toContainText("Hidden");
  await guest.reload();
  await expect(guest.getByText("Chicken momo")).toHaveCount(0);
  await toMenu(page);
  await expect(
    page.getByRole("region", { name: "Items in Mains" }),
  ).toContainText("Hidden at Downtown");
  expect(problems).toEqual([]);
});

test("several dishes are sold out in one press, and come back together", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await signIn(page, "manager");
  await page.getByRole("button", { name: /^All items/ }).click();
  await page.getByRole("checkbox", { name: "Select Chicken momo" }).check();
  await page.getByRole("checkbox", { name: "Select Thali plate" }).check();
  const bar = page.getByRole("region", { name: "Selected items" });
  await expect(bar).toContainText("2 selected");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-menu-chosen");
  await bar.getByRole("button", { name: "Sold out today" }).click();
  await expect(bar).toHaveCount(0);
  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/menu");
  await expect(
    guest.getByRole("link", { name: "Add Chicken momo" }),
  ).toHaveCount(0);

  await page.getByRole("button", { name: /^Sold out\W+3 items$/ }).click();
  const list = page.getByRole("region", { name: "Sold out", exact: true });
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await page.getByRole("checkbox", { name: "Select all: Sold out" }).check();
  await bar.getByRole("button", { name: "In stock" }).click();
  await expect(page.getByText("Nothing is sold out.")).toBeVisible();
  await guest.reload();
  await expect(
    guest.getByRole("link", { name: "Add Chicken momo" }),
  ).toBeVisible();
  expect(problems).toEqual([]);
});

test("two items added one after the other are two items", async ({ page }) => {
  await signIn(page);
  // The page for a new item can be kept as it was; it must start empty.
  await addItem(page, "Aloo chop", "6.50", "All locations");
  await addItem(page, "Sel roti", "4.00", "All locations");
  const mains = page.getByRole("region", { name: "Items in Mains" });
  await expect(
    mains.getByRole("link", { name: "Aloo chop", exact: true }),
  ).toBeVisible();
  await expect(
    mains.getByRole("link", { name: "Sel roti", exact: true }),
  ).toBeVisible();
});

test("staff do not get the menu screen", async ({ page }) => {
  await page.goto("/admin/menu");
  await page.getByLabel("Email").fill("staff@demo.example");
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByText("You don’t have access to this page"),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Menu" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Create category" }),
  ).toHaveCount(0);
});
