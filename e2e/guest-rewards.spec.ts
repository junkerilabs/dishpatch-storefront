import { expect, type Page, test } from "@playwright/test";
import { besideBoard, boardsDir } from "./boards";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
// The restaurant in the mock that runs a rewards program.
const lotus = "http://lotus.localhost:3100";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

async function signIn(page: Page, site: string, next: string) {
  await page.goto(`${site}/sign-in?next=${next}`);
  const form = page.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill("customer@demo.example");
  await form.getByLabel("Password", { exact: true }).fill("right");
  await form.getByRole("button", { name: "Sign in" }).click();
}

test("with no program, the account shows nothing about rewards", async ({
  page,
}) => {
  await signIn(page, "http://demo.localhost:3100", "/account/rewards");
  await expect(page).toHaveURL(/\/account$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Your account" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Rewards" })).toHaveCount(0);
});

test("a customer joins, sees their points and rewards, and leaves", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await signIn(page, lotus, "/account/rewards");
  await expect(
    page.getByRole("heading", { level: 1, name: "Rewards" }),
  ).toBeVisible();
  await expect(
    page.getByText("Earn 2 points for every $1 you spend."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Join rewards" }).click();

  const standing = page.getByRole("region", { name: /rewards$/ });
  await expect(standing).toContainText("175 points");
  await expect(standing).toContainText("Worth $5.00 off an order");
  await expect(standing).toContainText("Silver member");
  await expect(standing).toContainText("25 points to go for Gold");

  const rewards = page.getByRole("region", { name: "Rewards", exact: true });
  const rows = rewards.locator("[data-reward]");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Ready to use at checkout");
  await expect(rows.nth(1)).toContainText("25 points to go");
  await expect(rows.nth(2)).toContainText("For Gold members");

  // A cancelled order's points read clearly, and older rows load.
  const history = page.getByRole("region", { name: "Points history" });
  await expect(history.locator("[data-points]")).toHaveCount(4);
  await expect(history).toContainText(
    "Points taken back: the order was cancelled or refunded",
  );
  await expect(history).toContainText(
    "Points returned: the order was cancelled or refunded",
  );
  await history.getByRole("button", { name: "Show older points" }).click();
  await expect(history.locator("[data-points]")).toHaveCount(5);
  await expect(history).toContainText("Joining bonus");

  const birthday = page.getByRole("region", { name: "Your birthday" });
  await birthday.getByLabel("Month").selectOption("March");
  await birthday.getByLabel("Day").selectOption("14");
  await birthday.getByRole("button", { name: "Save birthday" }).click();
  await expect(birthday.getByRole("status")).toHaveText("Birthday saved.");

  await checkPage(page, "guest-rewards");
  if (boardsDir())
    await besideBoard(browser, page, "ThemeHimalAccount", "rewards");

  // Kept across a reload, and the side list has the page.
  await page.reload();
  await expect(birthday.getByLabel("Month")).toHaveValue("3");
  await expect(
    page
      .getByRole("navigation", { name: "Account pages" })
      .getByRole("link", { name: "Rewards" }),
  ).toHaveAttribute("aria-current", "page");

  await page.getByRole("button", { name: "Leave rewards" }).click();
  await page.getByRole("button", { name: "Yes, leave the program" }).click();
  await expect(
    page.getByText(/Your 175 points and history are kept/),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Join again" })).toBeVisible();
  expect(problems).toEqual([]);
});
