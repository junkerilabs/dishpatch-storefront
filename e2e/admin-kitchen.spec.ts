import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

// A tablet on its side in the kitchen.
test.use({ viewport: { width: 1024, height: 768 } });

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

const signIn = async (page: Page, role = "staff") => {
  await page.goto("/admin/orders/kitchen");
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: /Kitchen/ })).toBeVisible();
};

const rows = (page: Page) => page.locator("[data-order]");
const row = (page: Page, number: string) =>
  rows(page).filter({ hasText: `#${number}` });

test("the kitchen's tablet shows the same list, large, with no sidebar", async ({
  page,
  request,
}) => {
  const problems = watch(page);
  await request.post("http://localhost:4010/test/new-order", {
    data: { note: "Severe peanut allergy" },
  });
  await signIn(page, "owner");
  // The same orders in the same order as the orders screen.
  await expect(rows(page)).toHaveCount(6);
  expect(
    (await rows(page).allTextContents()).map(
      (text) => /#(A-\d+)/.exec(text)?.[1],
    ),
  ).toEqual(["A-102", "A-105", "A-157", "A-101", "A-106", "A-104"]);
  await expect(page.getByText("6 active orders")).toBeVisible();

  // No sidebar and no tab bar: the orders and nothing around them.
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByRole("complementary")).toHaveCount(0);

  // Notes stand out, and an allergy most of all.
  await expect(row(page, "A-102").locator("[data-note=note]")).toHaveText(
    "Note: No peanuts, please",
  );
  await expect(row(page, "A-157").locator("[data-note=allergy]")).toHaveText(
    "Allergy: Severe peanut allergy",
  );

  // Everything that can be pressed is at least 60 px high.
  const short = await page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        "button, a[href], select, label:has(input[type=radio])",
      ),
    ]
      .filter((control) => control.getClientRects().length > 0)
      .map((control) => ({
        name: control.textContent?.trim() || control.getAttribute("aria-label"),
        height: Math.round(control.getBoundingClientRect().height),
      }))
      .filter(({ height }) => height < 60),
  );
  expect(short).toEqual([]);
  // The words on a row are read from a metre away.
  expect(
    await row(page, "A-102")
      .getByText("Chicken momo")
      .evaluate((item) => Number.parseFloat(getComputedStyle(item).fontSize)),
  ).toBeGreaterThanOrEqual(20);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await checkPage(page, "admin-kitchen");
  expect(problems).toEqual([]);
});

test("one press moves an order on, and the last step asks first", async ({
  page,
}) => {
  await signIn(page);
  // Staff work at Downtown: only its orders are theirs.
  await expect(rows(page)).toHaveCount(2);
  const zoe = row(page, "A-101");
  await zoe.getByRole("button", { name: /Mark as ready/ }).click();
  await expect(zoe).toContainText("Ready");

  await zoe.getByRole("button", { name: /Picked up/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Mark order #A-101 as picked up?");
  await expect(dialog).toContainText("This can’t be undone.");
  await checkPage(page, "admin-kitchen-ask", false);
  // A slip: nothing changes.
  await dialog.getByRole("button", { name: "Go back" }).click();
  await expect(dialog).toBeHidden();
  await expect(zoe).toContainText("Ready");

  await zoe.getByRole("button", { name: /Picked up/ }).click();
  await dialog.getByRole("button", { name: "Mark picked up" }).click();
  await expect(zoe).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
});

test("it says when the network is down, and catches up by itself", async ({
  page,
  context,
  request,
}) => {
  await signIn(page, "owner");
  await expect(rows(page)).toHaveCount(5);
  await context.setOffline(true);
  await expect(page.getByText(/Connection lost\./)).toBeVisible({
    timeout: 15_000,
  });
  // What was on screen stays there.
  await expect(rows(page)).toHaveCount(5);
  // It stays in sight when the list is scrolled to its end.
  await rows(page).last().scrollIntoViewIfNeeded();
  await expect(page.getByText(/Connection lost\./)).toBeInViewport();
  await checkPage(page, "admin-kitchen-offline", false);

  // An order placed while the tablet was cut off shows once it is back.
  await request.post("http://localhost:4010/test/new-order");
  await page.mouse.move(2, 2);
  await context.setOffline(false);
  await expect(page.getByText(/Connection lost\./)).toBeHidden({
    timeout: 15_000,
  });
  await expect(rows(page)).toHaveCount(6, { timeout: 12_000 });
});

test("a tablet left on stays signed in when its token runs out", async ({
  page,
  request,
}) => {
  await signIn(page);
  await expect(rows(page)).toHaveCount(2);
  // Every access token runs out, as it does many times in a shift.
  await request.post("http://localhost:4010/test/expire-tokens");
  await request.post("http://localhost:4010/test/new-order", {
    data: { downtown: true },
  });
  await page.mouse.move(2, 2);
  await expect(rows(page)).toHaveCount(3, { timeout: 12_000 });
  await expect(page.getByLabel("Email")).toHaveCount(0);
});

test("the orders screen leads to the kitchen view and back", async ({
  page,
}) => {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill("staff@demo.example");
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Kitchen view" }).click();
  await expect(page).toHaveURL(/\/admin\/orders\/kitchen/);
  await expect(page.getByRole("heading", { name: /Kitchen/ })).toBeVisible();
  await page.getByRole("link", { name: "Exit kitchen view" }).click();
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
});
