import { expect, type Locator, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
// The restaurant in the mock that runs a rewards program.
const lotus = "http://lotus.localhost:3100";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

const signIn = async (page: Page, site: string, who: string) => {
  await page.goto(`${site}/admin/promos`);
  await page.getByLabel("Email").fill(who);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "Rewards and promos" }),
  ).toBeVisible();
};
const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
// A page that was left can stay in the document, hidden.
const shown = (locator: Locator) => locator.filter({ visible: true });
const program = (page: Page) =>
  shown(page.getByRole("region", { name: "Rewards program" }));
const toList = async (page: Page) => {
  await shown(page.getByRole("navigation", { name: "Breadcrumb" }))
    .getByRole("link", { name: "Rewards and promos" })
    .click();
  await expect(program(page)).toBeVisible();
};

test("an owner adds a reward a member then sees, archives it, changes the rules and adds a tier", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const problems = watch(page);
  await signIn(page, lotus, "owner@lotus.example");
  await expect(page.getByLabel("The rewards program this month")).toContainText(
    "1,052",
  );
  const card = program(page);
  await expect(card).toContainText("Earning2 pointsfor every $1 spent");
  await expect(card).toContainText(
    "Spending200 pointstake $10.00 off an order",
  );
  await expect(card.locator("li", { hasText: "Chef's table" })).toContainText(
    "20% off an order",
  );
  await expect(card.locator("li", { hasText: "Gold" }).last()).toContainText(
    "200 points in the last 12 months · earns 1.5× points",
  );
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-rewards");

  // A reward shows only the fields of its kind, and reads as one sentence.
  await card.getByRole("link", { name: "Add reward" }).click();
  await expect(page.getByRole("heading", { name: "New reward" })).toBeVisible();
  await expect(shown(page.getByLabel("Item that is free"))).toBeVisible();
  await shown(page.getByRole("radio", { name: "Amount off" })).check();
  await expect(shown(page.getByLabel("Item that is free"))).toHaveCount(0);
  await shown(page.getByRole("button", { name: "Save reward" })).click();
  await expect(shown(page.getByLabel("Name"))).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await shown(page.getByLabel("Name")).fill("$3 off");
  await shown(page.getByLabel("Cost in points")).fill("50");
  await shown(page.getByLabel("Amount to take off")).fill("3");
  await expect(
    shown(page.getByRole("region", { name: "In one sentence" })),
  ).toContainText(
    "Members with 50 points can claim $3.00 off an order, at every location, with no end date.",
  );
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-reward-new");
  await shown(page.getByRole("button", { name: "Save reward" })).click();
  await expect(page).toHaveURL(/\/admin\/promos\/rewards\/[0-9a-f-]+\?saved=1/);
  await expect(
    shown(page.getByText("Saved. Members can claim it now.")),
  ).toBeVisible();

  // A member sees it among the rewards.
  const context = await browser.newContext();
  const guest = await context.newPage();
  await guest.goto(`${lotus}/sign-in?next=/account/rewards`);
  const form = guest.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill("customer@demo.example");
  await form.getByLabel("Password", { exact: true }).fill("right");
  await form.getByRole("button", { name: "Sign in" }).click();
  await guest.getByRole("button", { name: "Join rewards" }).click();
  const rows = guest
    .getByRole("region", { name: "Rewards", exact: true })
    .locator("[data-reward]");
  await expect(rows).toHaveCount(4);
  await expect(rows.filter({ hasText: "$3 off" })).toContainText(
    "Ready to use at checkout",
  );

  // Archived, it is gone for the member and can be brought back.
  await toList(page);
  await card.getByRole("button", { name: /Archive\s*\$3 off/ }).click();
  const ask = page.getByRole("dialog", { name: "Archive $3 off?" });
  await ask.getByRole("button", { name: "Archive reward" }).click();
  await expect(ask).toBeHidden();
  await expect(card.locator("li", { hasText: "$3 off" })).toHaveCount(0);
  await guest.reload();
  await expect(rows).toHaveCount(3);
  await context.close();
  await card.getByRole("button", { name: "Show archived rewards" }).click();
  await card.getByRole("button", { name: /Bring back\s*\$3 off/ }).click();
  await card.getByRole("button", { name: "Show current rewards" }).click();
  await expect(card.locator("li", { hasText: "$3 off" })).toContainText(
    "50 points",
  );

  // Making points worth less is said plainly before saving.
  await card.getByRole("link", { name: "Edit program" }).click();
  const worth = shown(page.getByLabel("What one block takes off"));
  await expect(worth).toHaveValue("10.00");
  await expect(
    shown(page.getByRole("region", { name: "What this means" })),
  ).toContainText("A $40.00 order earns 80 points.");
  await worth.fill("5");
  await expect(
    shown(
      page.getByText(
        "This makes points worth less. 1,052 members hold 96,400 points, worth $4,820.00 now and $2,410.00 after this change.",
      ),
    ),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-rewards-program");
  await shown(page.getByRole("button", { name: "Save program" })).click();
  await expect(
    shown(page.getByText("Saved. Orders from now on follow the new rules.")),
  ).toBeVisible();
  await toList(page);
  await expect(card).toContainText("Spending200 pointstake $5.00 off an order");

  // A tier: added, refused when its name is taken, and archived for good.
  await card.getByRole("button", { name: "Add tier" }).click();
  const tier = page.getByRole("dialog", { name: "Add a tier" });
  await tier.getByLabel("Name").fill("gold");
  await tier.getByLabel("Points that reach it").fill("1000");
  await tier.getByLabel("Points earned are multiplied by").fill("2");
  await expect(tier).toContainText("A $40.00 order earns 160 points, not 80.");
  await tier.getByRole("button", { name: "Save tier" }).click();
  await expect(tier).toContainText("Another tier already has this name.");
  await tier.getByLabel("Name").fill("Platinum");
  await tier.getByRole("button", { name: "Save tier" }).click();
  await expect(tier).toBeHidden();
  const platinum = card.locator("li", { hasText: "Platinum" });
  await expect(platinum).toContainText("1,000 points in the last 12 months");
  await platinum.getByRole("button", { name: /Archive/ }).click();
  const gone = page.getByRole("dialog", { name: "Archive the Platinum tier?" });
  await expect(gone).toContainText("A tier cannot be brought back");
  await gone.getByRole("button", { name: "Archive tier" }).click();
  await expect(gone).toBeHidden();
  await expect(platinum).toHaveCount(0);
  // A tier a reward needs stays.
  await card
    .locator("li", { hasText: "Free delivery on every order" })
    .getByRole("button", { name: /Archive/ })
    .click();
  const needed = page.getByRole("dialog", { name: "Archive the Gold tier?" });
  await needed.getByRole("button", { name: "Archive tier" }).click();
  await expect(needed).toContainText("still needs this tier");
  await needed.getByRole("button", { name: "Cancel" }).click();
  expect(problems).toEqual([]);
});

test("an owner turns on a program that was never set up", async ({ page }) => {
  await signIn(page, "http://demo.localhost:3100", "owner@demo.example");
  const card = program(page);
  await expect(card).toContainText("The program is off");
  await card.getByRole("link", { name: "Edit program" }).click();
  const on = shown(
    page.getByRole("checkbox", { name: "The rewards program is on" }),
  );
  await expect(on).not.toBeChecked();
  await on.check();
  await shown(page.getByRole("button", { name: "Save program" })).click();
  await expect(
    shown(page.getByText("Saved. Orders from now on follow the new rules.")),
  ).toBeVisible();
  await toList(page);
  await expect(card).not.toContainText("The program is off");
  await expect(card).toContainText("Earning1 pointfor every $1 spent");
  await expect(card).toContainText("No rewards yet.");
});

test("a manager reads the program and changes nothing", async ({ page }) => {
  await signIn(page, lotus, "manager@lotus.example");
  const card = program(page);
  await expect(card).toContainText("Free masala chiya");
  await expect(card.getByRole("link", { name: "Edit program" })).toHaveCount(0);
  await expect(card.getByRole("link", { name: "Add reward" })).toHaveCount(0);
  await expect(card.getByRole("button", { name: /Archive/ })).toHaveCount(0);
  await page.goto(`${lotus}/admin/promos/program`);
  await expect(
    page.getByText("The program’s rules are an owner’s to set"),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
});
