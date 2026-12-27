import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

const downtown = "00000000-0000-4000-8000-000000000009";
const signIn = async (page: Page, role: string, path: string) => {
  await page.goto(path);
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
};
const home = (page: Page) => page.getByRole("region", { name: "Home page" });
const names = (page: Page) =>
  home(page)
    .getByRole("list", { name: "Home page sections" })
    .locator("> li p.font-bold")
    .evaluateAll((rows) =>
      rows.map((row) => row.firstChild?.textContent?.trim()),
    );
const fits = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth,
  );

test("an owner saves a draft, previews it, and publishes it", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", `/admin/website?location=${downtown}`);
  await expect(
    home(page).getByText("Published", { exact: true }),
  ).toBeVisible();
  expect(await names(page)).toEqual([
    "Top of the page",
    "Moving strip",
    "Featured dishes",
    "Offer of the week",
    "Our story",
    "Rewards and app",
    "Guest reviews",
    "Questions and answers",
  ]);
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-site-design");

  // The form for a section is the schema's fields.
  await home(page).getByRole("button", { name: "Edit Our story" }).click();
  const heading = home(page).getByLabel("Heading");
  await expect(heading).toHaveValue("How the kitchen started");
  await heading.fill("Thirty years of momo");
  await home(page)
    .getByLabel("Words", { exact: true })
    .fill("It began with one steamer.");
  await expect(home(page).getByText("Not saved")).toBeVisible();
  await checkPage(page, "admin-site-design-editing");
  await home(page).getByRole("button", { name: "Save draft" }).click();
  await expect(
    home(page).getByText(
      "Saved as a draft. Guests do not see it until you publish it.",
    ),
  ).toBeVisible();
  await expect(home(page).getByText("Draft not published")).toBeVisible();

  // The site has not changed.
  const guest = await browser.newContext();
  const site = await guest.newPage();
  await site.goto("/");
  await expect(site.getByText("How the kitchen started")).toBeVisible();
  await expect(site.getByText("Thirty years of momo")).toHaveCount(0);

  // A private preview shows the draft.
  await home(page).getByRole("button", { name: "Preview the draft" }).click();
  const link = home(page).getByRole("link", { name: /Open the preview/ });
  const preview = await guest.newPage();
  await preview.goto((await link.getAttribute("href")) ?? "");
  await expect(
    preview.getByText("Preview. Guests do not see this until it is published."),
  ).toBeVisible();
  await expect(preview.getByText("Thirty years of momo")).toBeVisible();

  // Published, guests see it.
  await home(page).getByRole("button", { name: "Publish changes" }).click();
  await expect(
    home(page).getByText("Published. Guests see the new home page now."),
  ).toBeVisible();
  await expect(home(page).getByText("Draft not published")).toHaveCount(0);
  await site.goto("/");
  await expect(site.getByText("Thirty years of momo")).toBeVisible();
  await guest.close();
  expect(problems).toEqual([]);
});

test("sections are moved with the keyboard, switched off and added", async ({
  page,
}) => {
  await signIn(page, "owner", `/admin/website?location=${downtown}`);
  await expect(
    home(page).getByText("Published", { exact: true }),
  ).toBeVisible();
  await home(page).getByRole("button", { name: "Move Our story" }).focus();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect
    .poll(() => names(page))
    .toEqual([
      "Top of the page",
      "Moving strip",
      "Our story",
      "Featured dishes",
      "Offer of the week",
      "Rewards and app",
      "Guest reviews",
      "Questions and answers",
    ]);
  await expect(home(page).getByText("Not saved")).toBeVisible();
  await home(page)
    .getByRole("switch", { name: "Show Guest reviews on the home page" })
    .click();
  await home(page).getByLabel("Add a section").selectOption("GALLERY");
  await home(page).getByRole("button", { name: "Add", exact: true }).click();
  await home(page).getByLabel("Heading").fill("From the kitchen");
  await home(page).getByRole("button", { name: "Add an item" }).click();
  await home(page).getByLabel("Link").fill("https//broken");
  await home(page).getByRole("button", { name: "Save draft" }).click();
  await expect(
    home(page)
      .getByText(/Use a page of your site, such as \/menu/)
      .last(),
  ).toBeVisible();
  await home(page).getByLabel("Link").fill("/menu");
  await home(page).getByRole("button", { name: "Save draft" }).click();
  await expect(home(page).getByText(/Saved as a draft/)).toBeVisible();

  // It is all still there after a reload, as a draft.
  await page.reload();
  await expect(home(page).getByText("Draft not published")).toBeVisible();
  expect((await names(page)).slice(2, 4)).toEqual([
    "Our story",
    "Featured dishes",
  ]);
  expect((await names(page)).at(-1)).toBe("Photo gallery");
  await expect(
    home(page).getByRole("switch", {
      name: "Show Guest reviews on the home page",
    }),
  ).toHaveAttribute("aria-checked", "false");
});

test("a save is refused when the design changed meanwhile, and nothing typed is lost", async ({
  page,
  request,
}) => {
  await signIn(page, "owner", `/admin/website?location=${downtown}`);
  await home(page).getByRole("button", { name: "Edit Our story" }).click();
  await home(page).getByLabel("Heading").fill("Thirty years of momo");
  await request.post("http://localhost:4010/test/site-look-changed");
  await home(page).getByRole("button", { name: "Save draft" }).click();
  await expect(
    home(page).getByText("The design was changed while you worked"),
  ).toBeVisible();
  await expect(home(page).getByLabel("Heading")).toHaveValue(
    "Thirty years of momo",
  );
  await home(page).getByRole("button", { name: "Save draft" }).click();
  await expect(home(page).getByText(/Saved as a draft/)).toBeVisible();
});

test("an owner asks for a design change and sees where it stands", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", `/admin/website?location=${downtown}`);
  const design = page.getByRole("region", { name: "Design" });
  const asked = design.getByRole("list", {
    name: "Design changes you asked for",
  });
  await expect(asked.getByRole("listitem")).toHaveCount(1);
  await expect(asked).toContainText("Please make the header a little darker.");
  await expect(asked).toContainText("Done");
  await design.getByRole("button", { name: /^Send to/ }).click();
  await expect(
    design.getByText("Write what you would like changed."),
  ).toBeVisible();
  await design
    .getByLabel("What would you like changed?")
    .fill("Our new logo colours, please.");
  await design.getByRole("button", { name: /^Send to/ }).click();
  await expect(design.getByText(/^Sent to/)).toBeVisible();
  await expect(asked.getByRole("listitem")).toHaveCount(2);
  await expect(asked.getByRole("listitem").first()).toContainText("Waiting");
  await expect(asked.getByRole("listitem").first()).toContainText(
    /a person at \w+ reads it/,
  );

  // The list of what is missing links to it.
  const setup = page.getByRole("region", { name: "Finish setting up" });
  await expect(
    setup.getByRole("link", { name: "Upload your logo" }),
  ).toBeVisible();
  await expect(setup).toContainText(/\d of \d done/);
  expect(problems).toEqual([]);
});

test("a manager reads the home page and previews it, and changes nothing", async ({
  page,
}) => {
  await signIn(page, "manager", `/admin/website?location=${downtown}`);
  await expect(
    home(page).getByText("Only an owner changes the home page"),
  ).toBeVisible();
  expect((await names(page))[4]).toBe("Our story");
  await expect(
    home(page).getByRole("button", { name: /Edit|Move|Save|Publish/ }),
  ).toHaveCount(0);
  await expect(
    home(page).getByRole("switch", { name: "Show Our story on the home page" }),
  ).toBeDisabled();
  await expect(page.getByRole("region", { name: "Design" })).toHaveCount(0);
  await home(page).getByRole("button", { name: "Preview the draft" }).click();
  await expect(
    home(page).getByRole("link", { name: /Open the preview/ }),
  ).toBeVisible();
  await checkPage(page, "admin-site-design-manager");
});
