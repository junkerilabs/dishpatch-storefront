import { expect, type Page, test } from "@playwright/test";
import { watch } from "../check-page";
import { accounts, password, pressSignIn } from "../local/backend";

const mode = process.env.EXPECT;
const storage = process.env.UPLOAD ?? "";
const photo = "e2e/pictures/kitchen.jpg";
const notAvailable = /Photos are not available on this site yet/;
const notSent = /could not be sent to the picture storage/;

async function signIn(page: Page) {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.owner);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
}
/** Every file the browser sent, and what the storage answered. */
function sent(page: Page) {
  const list: string[] = [];
  page.on("response", (response) => {
    if (response.request().method() === "PUT" && !response.url().includes("/api/"))
      list.push(`${new URL(response.url()).origin} ${response.status()}`);
  });
  return list;
}
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `shots/${name}.png` });
/** The picture is drawn, from the bucket's public address. */
async function drawn(page: Page, name: string | RegExp) {
  const picture = page.getByRole("img", { name }).first();
  await expect(picture).toHaveAttribute(
    "src",
    /^https:\/\/photos\.localhost:9443\/pictures\/dishpatch\//,
  );
  await picture.scrollIntoViewIfNeeded();
  await expect
    .poll(() => picture.evaluate((one: HTMLImageElement) => one.naturalWidth))
    .toBeGreaterThan(100);
}

if (mode === "off" || mode === "refused")
  test(`a logo when uploads are ${mode}`, async ({ page }) => {
    const files = sent(page);
    await signIn(page);
    await page.goto("/admin/website");
    const brand = page.getByRole("region", { name: "Brand" });
    await brand.getByLabel("Logo file").setInputFiles(photo);
    await expect(
      brand.getByText(mode === "off" ? notAvailable : notSent),
    ).toBeVisible();
    expect(files).toEqual([]);
    await shot(page, `logo-${mode}`);
  });

if (mode === "on") {
  test("a logo", async ({ page }) => {
    const problems = watch(page);
    const files = sent(page);
    await signIn(page);
    await page.goto("/admin/website");
    const brand = page.getByRole("region", { name: "Brand" });
    await brand.getByLabel("Logo file").setInputFiles(photo);
    await expect(brand.getByText("The new logo is on your site.")).toBeVisible();
    await drawn(page, "Your logo");
    expect(files).toEqual([`${storage} 200`]);
    expect(problems).toEqual([]);
    await shot(page, "logo");
  });

  test("a dish photo, which a guest sees", async ({ page, browser }) => {
    const problems = watch(page);
    const files = sent(page);
    const name = `Aloo chop ${Date.now()}`;
    await signIn(page);
    await page.goto("/admin/menu");
    // The demo restaurant's dishes are its one location's own.
    await page
      .getByRole("group", { name: "Which menu" })
      .getByRole("button", { name: / only$/ })
      .click();
    await page.getByRole("link", { name: "Add item" }).click();
    await page.getByLabel("Name").fill(name);
    await page.getByLabel("Price").fill("6.5");
    await expect(page.getByLabel("Category")).toHaveValue(/.+/);
    await page.getByLabel("Photo file").setInputFiles(photo);
    await page.getByRole("button", { name: "Save item" }).click();
    await expect(page.getByText("Saved. Guests see it now.")).toBeVisible();
    await drawn(page, name);
    expect(files).toEqual([`${storage} 200`]);
    expect(problems).toEqual([]);
    await shot(page, "dish");

    const guest = await (
      await browser.newContext({ ignoreHTTPSErrors: true })
    ).newPage();
    const guestProblems = watch(guest);
    await guest.goto("http://demo.localhost:3100/menu");
    const card = guest
      .locator("li", { has: guest.getByRole("heading", { name }) })
      .last();
    await card.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        card.locator("img").evaluate((one: HTMLImageElement) => one.naturalWidth),
      )
      .toBeGreaterThan(100);
    expect(guestProblems).toEqual([]);
    await shot(guest, "dish-guest");
  });

  test("an announcement's picture", async ({ page }) => {
    const problems = watch(page);
    const files = sent(page);
    await signIn(page);
    await page.goto("/admin/website");
    await page.getByRole("link", { name: "New message" }).click();
    await page.getByRole("radio", { name: "Alert pop-up" }).click();
    await page.getByLabel("Title").fill("Closed for a private party");
    await page
      .getByLabel("Words", { exact: true })
      .fill("We open again on Friday at 11 AM.");
    await page.getByLabel("Picture file").setInputFiles(photo);
    await page.getByRole("button", { name: "Save as a draft" }).click();
    await expect(page).toHaveURL(/\/admin\/website\/announcements\/[0-9a-f-]{36}/);
    await drawn(page, "Chosen for the announcement");
    expect(files).toEqual([`${storage} 200`]);
    expect(problems).toEqual([]);
    await shot(page, "announcement");
  });

  test("a location's photo", async ({ page }) => {
    const problems = watch(page);
    const files = sent(page);
    await signIn(page);
    await page.goto("/admin/settings");
    await page.getByLabel("Photo file").setInputFiles(photo);
    await drawn(page, /as guests see it$/);
    expect(files).toEqual([`${storage} 200`]);
    expect(problems).toEqual([]);
    await shot(page, "location");
  });
}
