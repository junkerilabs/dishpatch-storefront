import { expect, type Page, test } from "@playwright/test";
import { besideBoard, boardsDir } from "./boards";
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
const onePixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGM4UWHzHwAGBAJ87l7R9AAAAABJRU5ErkJggg==",
  "base64",
);
const servePhotos = (page: Page) =>
  page.route("https://photos.test/**", (route) =>
    route.fulfill({ contentType: "image/png", body: onePixel }),
  );
const fits = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth,
  );

test("an owner changes the logo, the colour and the legal links", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await servePhotos(page);
  await signIn(page, "owner", `/admin/website?location=${downtown}`);
  const brand = page.getByRole("region", { name: "Brand" });
  await expect(brand.getByLabel("Main colour")).toHaveValue("#C2380F");
  const list = page.getByRole("region", {
    name: "Pop-ups and the announcement bar",
  });
  await expect(list.getByRole("link", { name: /Momo Monday/ })).toBeVisible();
  await expect(list).toContainText("3 of 20 announcements used.");
  // The look of the site is not changed here.
  await expect(
    page.getByText(/theme|layout options|accent colour/i),
  ).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-website");
  if (boardsDir())
    await besideBoard(browser, page, "AdminWebsite", "admin-website");

  // The colour shows on a button before anything is saved.
  const button = brand.getByRole("region", { name: "The colour on a button" });
  await brand.getByLabel("Main colour").fill("#FFE08A");
  await expect(button).toContainText(
    "too faint next to your site’s background",
  );
  await brand.getByLabel("Main colour").fill("#1b64be");
  await expect(button).toContainText(/Contrast \d+\.\d to 1/);
  await expect(button).toContainText("easy to read");
  await brand.getByLabel("Main colour").fill("blue");
  await brand.getByLabel("Terms page").fill("namche.example/terms");
  await brand.getByRole("button", { name: "Save brand" }).click();
  await expect(brand.getByText(/Use a colour like #B3261E/)).toBeVisible();
  await expect(
    brand.getByText("Use a full address that starts with https://"),
  ).toBeVisible();
  await brand.getByLabel("Main colour").fill("#1B64BE");
  await brand.getByLabel("Terms page").fill("https://namche.example/terms");
  await brand.getByRole("button", { name: "Save brand" }).click();
  await expect(brand.getByText("Saved. Your site shows it now.")).toBeVisible();

  // An SVG is refused with the reason; a PNG is taken.
  await brand.getByLabel("Logo file").setInputFiles({
    name: "logo.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"),
  });
  await expect(brand.getByText(/An SVG logo is not taken/)).toBeVisible();
  await brand.getByLabel("Logo file").setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: onePixel,
  });
  await expect(brand.getByText("The new logo is on your site.")).toBeVisible();
  await expect(brand.getByRole("img", { name: "Your logo" })).toBeVisible();
  await expect(
    brand.getByRole("button", { name: "Replace logo" }),
  ).toBeVisible();

  // It is all still there after a reload.
  await page.reload();
  await expect(brand.getByLabel("Main colour")).toHaveValue("#1B64BE");
  await expect(brand.getByLabel("Terms page")).toHaveValue(
    "https://namche.example/terms",
  );
  expect(problems).toEqual([]);
});

test("a manager publishes a pop-up and a guest sees it on the site", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await servePhotos(page);
  await signIn(page, "manager", `/admin/website?location=${downtown}`);
  // The brand is the owner's.
  const brand = page.getByRole("region", { name: "Brand" });
  await expect(
    brand.getByText("Only an owner changes the brand"),
  ).toBeVisible();
  await expect(brand.getByLabel("Main colour")).toBeDisabled();
  await expect(brand.getByRole("button", { name: "Save brand" })).toHaveCount(
    0,
  );

  await page.getByRole("link", { name: "New message" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "New message" }),
  ).toBeVisible();
  // An offer starts where the backend would put it, and may carry a code.
  await expect(page.getByLabel("Shown on")).toHaveValue("HOME_PAGE");
  await expect(page.getByLabel("How often a guest sees it")).toHaveValue(
    "ONCE_PER_VISIT",
  );
  await expect(page.getByLabel("Promo code")).toBeVisible();
  // An alert shows on every page, and has no code.
  await page.getByRole("radio", { name: "Alert pop-up" }).click();
  await expect(page.getByLabel("Shown on")).toHaveValue("EVERY_PAGE");
  await expect(page.getByLabel("Promo code")).toHaveCount(0);

  // Nothing is saved without a title and words.
  await page.getByRole("button", { name: "Save as a draft" }).click();
  await expect(page.getByText("Give it a title.")).toBeVisible();
  await expect(page.getByText("Write what it says.")).toBeVisible();

  await page.getByLabel("Title").fill("Closed for a private party");
  await page
    .getByLabel("Words", { exact: true })
    .fill("We open again on Friday at 11 AM.");
  await page.getByLabel("Button words").fill("See the menu");
  await page.getByLabel("Button opens").fill("https://elsewhere.example");
  await page.getByRole("button", { name: "Save as a draft" }).click();
  await expect(
    page.getByText(/Use a page of your own site, starting with a slash/),
  ).toBeVisible();
  await page.getByLabel("Button opens").fill("/menu");
  await page.getByLabel("Picture file").setInputFiles({
    name: "party.png",
    mimeType: "image/png",
    buffer: onePixel,
  });
  await expect(
    page.getByText("Sent when the announcement is saved."),
  ).toBeVisible();

  // The preview is the storefront's own pop-up, in its theme.
  const frame = page.locator(
    'iframe[title="The announcement as guests see it"]',
  );
  // Safari's engine draws a frame only once it is on the screen.
  await frame.scrollIntoViewIfNeeded();
  const preview = frame.contentFrame();
  await expect(
    preview.getByRole("heading", { name: "Closed for a private party" }),
  ).toBeVisible();
  await expect(preview.getByText("See the menu")).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-website-message");

  // A draft is saved, and no guest sees it.
  await page.getByRole("button", { name: "Save as a draft" }).click();
  await expect(page).toHaveURL(/\/admin\/website\/announcements\/0000/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Closed for a private party" }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Chosen for the announcement" }),
  ).toBeVisible();
  const guest = await browser.newContext();
  const site = await guest.newPage();
  await site.goto("/");
  await expect(site.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(site.getByText("Closed for a private party")).toHaveCount(0);

  // Switched on, it shows.
  await page.getByRole("checkbox", { name: "Show it on the site" }).click();
  await page.getByRole("button", { name: "Save and show" }).click();
  await expect(
    page.getByText("Saved. Guests see it when its days and dates say so."),
  ).toBeVisible();
  await site.goto("/menu");
  const popup = site.getByRole("dialog", {
    name: "Closed for a private party",
  });
  await expect(popup).toBeVisible();
  await expect(popup).toContainText("We open again on Friday at 11 AM.");
  await expect(popup.getByRole("link", { name: "See the menu" })).toBeVisible();
  await guest.close();

  // The list has it, and can switch it off again.
  await page.getByRole("link", { name: "Back to Website" }).click();
  const list = page.getByRole("region", {
    name: "Pop-ups and the announcement bar",
  });
  await expect(list).toContainText("4 of 20 announcements used.");
  const row = list.getByRole("row", { name: /Closed for a private party/ });
  await expect(row).toContainText("Alert pop-up");
  await expect(row).toContainText("Once per visit, every page");
  await row.getByRole("switch").click();
  await expect(row.getByRole("switch")).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await expect(row).toContainText("Draft");

  // And it can be removed for good.
  await row.getByRole("link", { name: "Closed for a private party" }).click();
  await page.getByRole("button", { name: "Remove this announcement" }).click();
  await page.getByRole("button", { name: "Remove announcement" }).click();
  await expect(list).toContainText("3 of 20 announcements used.");
  expect(problems).toEqual([]);
});

test("a full location says so and takes no more", async ({ page, request }) => {
  await request.post("http://localhost:4010/test/announcements-full", {
    data: { locationId: downtown },
  });
  await signIn(page, "owner", `/admin/website?location=${downtown}`);
  await expect(page.getByText("20 of 20: this location is full")).toBeVisible();
  await expect(page.getByRole("link", { name: "New message" })).toHaveCount(0);
  await page.goto(`/admin/website/announcements/new?location=${downtown}`);
  await expect(page.getByText("This location is full")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save as a draft" }),
  ).toBeDisabled();
});
