import { expect, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

test("a guest browses and searches the menu", async ({ page }) => {
  const problems = watch(page);
  const response = await page.goto("/menu");
  // The menu is in the page as it arrives, for search engines.
  const html = (await response?.text()) ?? "";
  expect(html).toContain("Chicken momo");
  expect(html).toContain("$12.50");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Namche Kitchen menu",
  );
  await expect(
    page.getByRole("heading", { level: 2, name: "Mains" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Add Chicken momo" }),
  ).toHaveAttribute("href", /^\/menu\?item=/);
  // A sold-out dish cannot be added, and says so.
  await expect(
    page.getByRole("button", { name: "Sold out: Thukpa" }),
  ).toHaveAttribute("aria-disabled", "true");
  await checkPage(page, "menu");

  const search = page.getByRole("searchbox", { name: "Search the menu" });
  await search.fill("momo");
  await expect(page.getByRole("heading", { level: 3 })).toHaveText([
    "Chicken momo",
  ]);
  await search.fill("pizza");
  await expect(page.getByText("Nothing on the menu matches")).toBeVisible();
  await page.getByRole("button", { name: "Show the whole menu" }).click();
  await expect(page.getByRole("heading", { level: 3 })).toHaveCount(3);

  // The order summary sits beside the menu only where there is room for both.
  const narrow = (page.viewportSize()?.width ?? 0) <= 960;
  await expect(
    page.getByRole("complementary", { name: "Your order" }),
  ).toBeVisible({ visible: !narrow });
  expect(problems).toEqual([]);
});

test("each restaurant's menu page shows its own dishes", async ({ page }) => {
  await page.goto("http://lotus.localhost:3100/menu");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Lotus Thai menu",
  );
  await expect(page.getByRole("heading", { name: "Pad see ew" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Chicken momo" })).toHaveCount(
    0,
  );
});

test("the button that adds a dish does not move when the price arrives", async ({
  page,
}) => {
  let answer = () => {};
  const asked = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/cart-check", async (route) => {
    await asked;
    await route.continue();
  });
  await page.goto("/menu");
  await page.getByRole("link", { name: "Add Chicken momo" }).click();
  const sheet = page.getByRole("dialog", { name: "Chicken momo" });
  const add = sheet.getByRole("button", { name: /Add to order/ });
  await expect(add).toHaveAccessibleName("Add to order");
  // The sheet grows a little as it opens.
  await sheet.evaluate((one) =>
    Promise.all(one.getAnimations().map(({ finished }) => finished)),
  );
  const before = await add.boundingBox();
  answer();
  await expect(add).toHaveAccessibleName(/\$12\.50/);
  expect(await add.boundingBox()).toEqual(before);
});

test("a guest picks a dish's options and adds it to the order", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("/menu");
  const open = page.getByRole("link", {
    name: "Choose options for Thali plate",
  });
  await open.click();
  // The sheet has its own address.
  await expect(page).toHaveURL(/\/menu\?item=/);
  const sheet = page.getByRole("dialog", { name: "Thali plate" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("radio", { name: /Jackfruit/ })).toBeDisabled();

  // Adding without the required choice says what is missing.
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet.getByText("Choose one")).toBeVisible();
  await expect(sheet).toBeVisible();

  await sheet.getByRole("radio", { name: "Paneer" }).check();
  await expect(
    sheet.getByRole("button", { name: /Add to order/ }),
  ).toContainText("$15.00");
  // The server prices the extras and the quantity.
  await sheet.getByRole("checkbox", { name: /Extra roti/ }).check();
  await sheet.getByRole("button", { name: "One more" }).click();
  await expect(
    sheet.getByRole("button", { name: /Add to order/ }),
  ).toContainText("$34.00");
  await sheet.getByLabel("Note for the kitchen").fill("No onions");
  await checkPage(page, "dish-sheet");

  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/menu$/);
  await expect(
    page.getByRole("status").filter({ hasText: "Thali plate added" }),
  ).toHaveText("Thali plate added to your order.");
  await expect(open).toBeFocused();
  // The cart holds ids, choices, quantity and the note. No name, no price.
  const saved = await page.evaluate(() =>
    Object.entries(localStorage).filter(([key]) =>
      key.startsWith("dishpatch.cart."),
    ),
  );
  expect(saved).toHaveLength(1);
  const cart = JSON.parse(saved[0][1]);
  expect(cart.lines).toHaveLength(1);
  expect(Object.keys(cart.lines[0]).sort()).toEqual([
    "choiceIds",
    "itemId",
    "key",
    "note",
    "quantity",
  ]);
  expect(cart.lines[0]).toMatchObject({ quantity: 2, note: "No onions" });
  expect(problems).toEqual([]);
});

test("the dish sheet opens from its link, and Back and Escape close it", async ({
  page,
}) => {
  await page.goto("/menu");
  await page.getByRole("link", { name: "Add Chicken momo" }).click();
  await expect(
    page.getByRole("dialog", { name: "Chicken momo" }),
  ).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toBeHidden();

  const link = await page
    .getByRole("link", { name: "Choose options for Thali plate" })
    .getAttribute("href");
  await page.goto(link ?? "");
  const sheet = page.getByRole("dialog", { name: "Thali plate" });
  await expect(sheet).toBeVisible();
  // The keyboard stays inside the sheet.
  for (let presses = 0; presses < 20; presses++) {
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(
        () => document.activeElement?.closest('[role="dialog"]') !== null,
      ),
    ).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/menu$/);
});
