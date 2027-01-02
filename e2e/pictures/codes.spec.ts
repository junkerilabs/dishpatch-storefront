import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import { asOwner, openAllDay, setCashOnPickup } from "../local/backend";

/** A promo code beside an automatic discount, to a placed order, on the real server. */
const picture = (page: Page, name: string) =>
  page.screenshot({ path: "pictures/co-" + name + ".jpg", type: "jpeg", quality: 70, fullPage: true });

async function ready(request: APIRequestContext) {
  const [location] = (await (await request.get("/api/v1/locations")).json()).content;
  await setCashOnPickup(request, location.id, true);
  await openAllDay(request, location.id);
  const headers = await asOwner(request);
  const since = new Date(Date.now() - 60_000).toISOString();
  const code = async (percentOff: string) => {
    const word = "P" + percentOff + "X" + Date.now().toString(36).toUpperCase();
    const made = await request.post("/api/v1/coupons", {
      headers,
      data: { code: word, type: "PERCENTAGE", percentOff, validFrom: since },
    });
    expect(made.status(), await made.text()).toBe(201);
    return word;
  };
  const menu = await (await request.get("/api/v1/locations/" + location.id + "/menu")).json();
  const dish = menu.categories
    .flatMap((one: { items?: object[] }) => one.items ?? [])
    .find((one: { available: boolean }) => one.available);
  return { headers, code, dish };
}

const seen = (page: Page, text: string) =>
  page.getByText(text).filter({ visible: true }).first();
const total = (page: Page) => page.getByTestId("total").filter({ visible: true });
const worse = "This order already has a better discount.";

async function toCart(page: Page, dish: { id: string; name: string }) {
  await page.goto("/menu?item=" + dish.id);
  const sheet = page.getByRole("dialog", { name: dish.name });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await page.goto("/cart");
  await expect(seen(page, "Opening week")).toBeVisible();
}

async function apply(page: Page, code: string) {
  await page.getByLabel("Promo code").filter({ visible: true }).fill(code);
  await page.getByRole("button", { name: "Apply" }).filter({ visible: true }).click();
}

async function place(page: Page, request: APIRequestContext, headers: Record<string, string>, name: string) {
  await page.getByRole("radio", { name: "Pay at pickup" }).check();
  await page.getByLabel("Full name").fill("Code test");
  await page.getByLabel("Email", { exact: true }).fill("e2e-code@example.test");
  await page.getByLabel("Mobile number").fill("+12175550142");
  const button = page.getByRole("button", { name: /Place pickup order/ });
  await expect(button).toBeEnabled();
  await page.waitForTimeout(1000);
  await expect(button).toBeEnabled();
  const shown = await total(page).innerText();
  await picture(page, name + "-checkout");
  const placing = page.waitForResponse(
    (answer) => answer.url().endsWith("/orders") && answer.request().method() === "POST",
  );
  await button.click();
  const placed = await placing;
  expect(placed.status(), await placed.text()).toBe(201);
  const order = await placed.json();
  await page.waitForTimeout(1500);
  await picture(page, name + "-placed");
  const read = await (await request.get("/api/v1/orders/" + order.id, { headers })).json();
  console.log("@@co " + name + ": page " + shown + ", server " + JSON.stringify(read.totals));
  expect("$" + read.totals.total).toBe(shown);
  return read;
}

test.beforeAll(async ({ browser }) => {
  // The owner's own discount, made in the admin as an owner does.
  const { accounts, password, pressSignIn } = await import("../local/backend");
  const page = await browser.newPage();
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.owner);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  await page.goto("/admin/promos/discounts/new");
  await page.getByLabel("Name", { exact: true }).fill("Opening week");
  await page.getByRole("textbox", { name: "Discount percentage" }).fill("20");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Opening week" })).toBeVisible();
  await page.close();
});

test("a code that saves less: the order goes through with the automatic discount", async ({ page, request }) => {
  const { headers, code, dish } = await ready(request);
  const word = await code("5");
  await toCart(page, dish);
  const before = await total(page).innerText();
  // In the cart, and once more at checkout.
  await apply(page, word);
  await expect(seen(page, worse)).toBeVisible();
  await expect(total(page)).toHaveText(before);
  await picture(page, "less-cart");
  await page.getByRole("link", { name: "Go to checkout" }).click();
  await expect(page.getByLabel("Full name")).toBeVisible();
  await apply(page, word);
  await expect(seen(page, worse)).toBeVisible();
  await expect(seen(page, "Opening week")).toBeVisible();
  const order = await place(page, request, headers, "less");
  await expect(seen(page, "Opening week")).toBeVisible();
  expect(JSON.stringify(order)).not.toContain(word);
});

test("a code that saves more: it takes the automatic discount's place", async ({ page, request }) => {
  const { headers, code, dish } = await ready(request);
  const word = await code("50");
  await toCart(page, dish);
  const before = await total(page).innerText();
  await apply(page, word);
  await expect(seen(page, "applied")).toBeVisible();
  await expect(total(page)).not.toHaveText(before);
  await picture(page, "more-cart");
  await page.getByRole("link", { name: "Go to checkout" }).click();
  const order = await place(page, request, headers, "more");
  expect(Number(order.totals.discount)).toBeGreaterThan(0);
});
