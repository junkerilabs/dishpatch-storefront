import { expect, test } from "@playwright/test";
import { besideBoard, boardsDir } from "./boards";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

test("a guest with a full cart registers, signs in and is back at checkout", async ({
  page,
  isMobile,
  browser,
}) => {
  const problems = watch(page);
  await page.goto("/menu");
  await page.getByRole("link", { name: "Add Chicken momo" }).click();
  const sheet = page.getByRole("dialog", { name: "Chicken momo" });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();

  await page.goto("/sign-in?next=/checkout");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Welcome to Namche Kitchen",
  );
  await checkPage(page, "guest-sign-in");
  if (boardsDir()) await besideBoard(browser, page, "ThemeHimalAuth", "auth");
  // Not offered, because the backend has none of them.
  await expect(
    page.getByText(
      /sign-in link|Mobile number|offers by email|Keep me signed in/i,
    ),
  ).toHaveCount(0);

  // Creating an account: a password that is too short stays on its field.
  const create = page.getByRole("form", { name: "Create an account" });
  await create.getByLabel("Full name").fill("Asha Rai");
  await create.getByLabel("Email").fill("customer@demo.example");
  await create.getByLabel("Password", { exact: true }).fill("short");
  await expect(create.getByLabel("Password", { exact: true })).toHaveAttribute(
    "autocomplete",
    "new-password",
  );
  // The password can be shown.
  await create.getByRole("button", { name: "Show password" }).click();
  await expect(create.getByLabel("Password", { exact: true })).toHaveAttribute(
    "type",
    "text",
  );
  await create.getByLabel("Password", { exact: true }).fill("long enough 1");
  await expect(
    create.getByText(
      /Ordering while signed in, saved addresses and rewards need it/,
    ),
  ).toBeVisible();
  await create.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toContainText("customer@demo.example");
  expect(
    (await (await page.request.get(`${mock}/test/orders-placed`)).json())
      .registered,
  ).toEqual(["customer@demo.example"]);

  // Signing in: a wrong password, then the right one.
  const signIn = page.getByRole("form", { name: "Sign in" });
  await signIn.getByLabel("Email").fill("customer@demo.example");
  await signIn.getByLabel("Password", { exact: true }).fill("wrong");
  await signIn.getByRole("button", { name: "Sign in" }).click();
  await expect(
    signIn.getByText(
      "That email and password don’t match. Check both and try again.",
    ),
  ).toBeVisible();
  await signIn.getByLabel("Password", { exact: true }).fill("right");
  await signIn.getByRole("button", { name: "Sign in" }).click();

  // Back where they came from, with the cart kept and their name filled in.
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByText("1 ×")).toBeVisible();
  await expect(page.getByLabel("Name")).toHaveValue("Demo Customer");
  if (!isMobile)
    await expect(
      page.locator("[data-signed-in]").filter({ visible: true }),
    ).toContainText("Demo");
  expect(problems).toEqual([]);
});

test("a crafted address cannot send a guest to another site", async ({
  page,
}) => {
  await page.goto("/sign-in?next=https://evil.example/");
  const signIn = page.getByRole("form", { name: "Sign in" });
  await signIn.getByLabel("Email").fill("customer@demo.example");
  await signIn.getByLabel("Password", { exact: true }).fill("right");
  await signIn.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/demo\.localhost:3100\/$/);
});
