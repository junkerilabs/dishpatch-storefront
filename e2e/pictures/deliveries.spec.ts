import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import {
  accounts,
  asOwner,
  openAllDay,
  password,
  pressSignIn,
} from "../local/backend";

const env = {
  ...process.env,
  BASE: "http://demo.localhost:3200",
  PW: password,
  FIELDS:
    "name,address,phone,email,description,timeZone,taxRate,restaurantFee,minOrderAmount,pickupMinOrderAmount,deliveryMinOrderAmount,preparationMinutes,pickupPreparationMinutes,deliveryPreparationMinutes,lastOrderBufferMinutes,autoAcceptOrders,cateringInquiries",
};
const run = (file: string, ...args: string[]) => {
  const said = execFileSync("node", [`e2e/pictures/${file}`, ...args], {
    env,
  }).toString();
  console.log(said);
  return said;
};
type Made = { what: string; id: string; n: string };
const made = (): Made[] =>
  JSON.parse(readFileSync("/tmp/deliveries.json", "utf8"));
const one = (what: string) => {
  const found = made().find((order) => order.what === what);
  if (!found) throw new Error(`No ${what}`);
  return found;
};
const picture = (page: Page, name: string) =>
  page.screenshot({
    path: `pictures/${name}.jpg`,
    type: "jpeg",
    quality: 80,
    fullPage: true,
  });
const words = async (page: Page) =>
  (await page.locator("main").innerText()).replace(/\n+/g, " | ");

test.describe.configure({ mode: "serial" });
test.beforeEach(async ({ page }) => {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.owner);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
});

test("a delivery area and its fee, set in the portal", async ({ page }) => {
  const headers = await asOwner(page.request);
  const id = (
    await (await page.request.get("/api/v1/locations", { headers })).json()
  ).content[0].id;
  await openAllDay(page.request, id);
  run("deliveries.mjs", "setup");
  await page.goto("/admin/settings?tab=delivery");
  await page.getByRole("button", { name: "Add to map" }).click();
  await expect(page.getByText("isn’t on the map")).toHaveCount(0);
  await page.getByRole("button", { name: "Add zone" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Downtown");
  await page.getByLabel(/^Radius \(/).fill("3");
  await page.getByLabel(/^Delivery fee \(/).fill("4.50");
  await page.getByLabel(/^Minimum order amount \(/).fill("5");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Edit Downtown" }),
  ).toBeVisible();
  const tryIt = async (street: string) => {
    await page.getByLabel("Street address").fill(street);
    await page.getByLabel("ZIP code").fill("62701");
    await page.getByRole("button", { name: "Check address" }).click();
    await expect(
      page.getByRole("button", { name: "Check address" }),
    ).toBeEnabled();
    await page.waitForTimeout(1000);
    const card = page.getByRole("region", { name: "Check an address" });
    console.log(
      `== try ${street}: ${(await card.innerText()).replace(/\n+/g, " | ")}`,
    );
  };
  await tryIt("1 Far Road");
  await tryIt("12 Oak Street");
  await picture(page, "area");
});

test("every delivery to its end in the portal", async ({ page }) => {
  run("deliveries.mjs", "make");
  await page.goto("/admin/orders");
  await expect(
    page.getByRole("row").filter({ hasText: `#${one("Grubhub").n}` }),
  ).toBeVisible();
  await page.waitForTimeout(1500);
  await picture(page, "list");

  // Pressed through from the list.
  const expected: Record<string, string[]> = {
    "delivery guest": ["Mark as in progress", "Mark as ready", "Send out", "Delivered"],
    DoorDash: ["Mark as in progress", "Mark as ready", "Picked up"],
    Grubhub: ["Mark as in progress", "Mark as ready", "Picked up"],
  };
  for (const [what, steps] of Object.entries(expected)) {
    const row = page.getByRole("row").filter({ hasText: `#${one(what).n}` });
    for (const step of steps) {
      await row.getByRole("button", { name: new RegExp(`^${step}`) }).click();
      console.log(`== ${what}: ${step}`);
      if (step === "Send out") {
        await expect(
          row.getByRole("button", { name: /^Delivered/ }),
        ).toBeVisible();
        await picture(page, "list-out");
      }
    }
    await expect(row).toHaveCount(0, { timeout: 15_000 });
    console.log(`== ${what}: finished`);
  }

  // On a phone, from the order's own page.
  const second = one("delivery guest 2");
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/admin/orders/${second.id}`);
  for (const step of expected["delivery guest"]) {
    const button = page
      .getByRole("button", { name: new RegExp(`^${step}`) })
      .first();
    await expect(button).toBeEnabled();
    if (step !== "Mark as ready") await picture(page, `phone-${step.split(" ")[0]}`);
    await button.click();
    await expect(button).toHaveCount(0);
  }
  console.log(`== phone, at the end: ${await words(page)}`);
  await picture(page, "phone-end");

  // Cancelled while it is on the way out.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/admin/orders/${one("delivery to cancel").id}`);
  await page.getByRole("button", { name: /^Mark as in progress/ }).first().click();
  await page.getByRole("button", { name: "Cancel order" }).click();
  await page.getByLabel("Reason").fill("The guest moved");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel order" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  console.log(`== cancelled: ${await words(page)}`);
  await expect(page.getByText(/Refund the cash manually|Paid in cash|Not paid/)).toBeVisible();
  await expect(page.getByText(/Springfield, IL 62701/)).toBeVisible();
  await picture(page, "cancelled");

  for (const what of ["DoorDash", "Grubhub"]) {
    await page.goto(`/admin/orders/${one(what).id}`);
    await expect(page.getByText(one(what).n).first()).toBeVisible();
    await page.waitForTimeout(1000);
    console.log(`== ${what} page: ${await words(page)}`);
    await picture(page, `page-${what}`);
  }
});

test("a cash delivery where staff use a till", async ({ page }) => {
  run("till.mjs");
  const third = one("delivery guest 3");
  await page.goto("/admin/orders");
  const row = page.getByRole("row").filter({ hasText: `#${third.n}` });
  for (const step of ["Mark as in progress", "Mark as ready", "Send out", "Delivered"])
    await row.getByRole("button", { name: new RegExp(`^${step}`) }).click();
  await page.waitForTimeout(2500);
  console.log(`== refused on the list: ${await words(page)}`);
  await expect(
    page.getByText(/Take payment at the POS/),
  ).toBeVisible();
  await picture(page, "till-refused-list");
  await page.goto(`/admin/orders/${third.id}`);
  await page.getByRole("button", { name: /^Delivered/ }).first().click();
  await page.waitForTimeout(2500);
  console.log(`== refused on the order: ${await words(page)}`);
  await picture(page, "till-refused-order");
  run("till.mjs", third.id);
  await page.reload();
  await page.getByRole("button", { name: /^Delivered/ }).first().click();
  await expect(page.getByRole("button", { name: /^Delivered/ })).toHaveCount(0);
  console.log(`== after the till took it: ${await words(page)}`);
});
