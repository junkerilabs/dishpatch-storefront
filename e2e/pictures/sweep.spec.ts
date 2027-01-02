import { expect, type Page, test } from "@playwright/test";
import { accounts, asOwner, password, pressSignIn } from "../local/backend";

const tabs = [
  "location",
  "delivery",
  "printers",
  "stations",
  "tables",
  "devices",
  "ways-to-pay",
  "emails",
  "fees",
  "plan",
  "team",
  "security",
];
const admin = [
  "/admin",
  "/admin/orders",
  "/admin/orders/kitchen",
  "/admin/menu",
  "/admin/menu/items/new",
  "/admin/customers",
  "/admin/promos",
  "/admin/promos/codes/new",
  "/admin/promos/campaigns/new",
  "/admin/promos/program",
  "/admin/promos/rewards/new",
  "/admin/promos/members",
  "/admin/reports",
  "/admin/reviews",
  "/admin/gift-cards",
  "/admin/payments",
  "/admin/payments/stripe",
  "/admin/payments/flagged",
  "/admin/activity",
  "/admin/time-sheets",
  "/admin/website",
  "/admin/website/announcements/new",
  "/admin/account",
  "/admin/connect",
  ...tabs.map((tab) => `/admin/settings?tab=${tab}`),
];
const guest = ["/", "/menu", "/gift-cards", "/cart", "/checkout", "/reserve", "/reservations", "/sign-in", "/register", "/forgot-password", "/account", "/account/orders", "/account/rewards", "/orders/lookup", "/locations", "/contact"];

/** Opens each page and writes down all that went wrong on it. */
async function sweep(page: Page, who: string, paths: string[]) {
  let at = "";
  const faults: string[] = [];
  const note = (text: string) => faults.push(`${who} ${at}: ${text.slice(0, 300)}`);
  page.on("pageerror", (error) => note(`page error ${error.message}`));
  page.on("console", (line) => {
    if (line.type() === "error" && !/Failed to load resource/.test(line.text())) note(`console ${line.text()}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 400) note(`${response.status()} ${response.request().method()} ${new URL(response.url()).pathname}`);
  });
  for (const path of paths) {
    at = path;
    const answer = await page.goto(path);
    await page.waitForTimeout(1500);
    const text = (await page.locator("body").innerText()).replace(/\s+/g, " ");
    const bad = text.match(/[^.]*(could not|couldn’t|went wrong|Coneeko|Dishpatch|not found)[^.]*\./i);
    if (bad) note(`says "${bad[0].trim()}"`);
    const old = who === "guest" ? null : text.match(/.{0,40}\b(till|tills|kitchen screen|choice|dishes)\b.{0,40}/i);
    if (old) console.log(`@@old word ${who} ${path}: ${old[0]}`);
    console.log(`@@ ${who} ${path} ${answer?.status()} ${text.slice(0, 160)}`);
    await page.screenshot({ path: `pictures/${who}-${path.replace(/\W+/g, "_")}.jpg`, type: "jpeg", quality: 60, fullPage: true });
  }
  console.log(`@@faults ${who} ${faults.length}\n${[...new Set(faults)].join("\n")}`);
  return faults;
}

for (const who of ["owner", "manager", "staff"] as const)
  test(`every page of the portal as ${who}`, async ({ page, request }) => {
    const headers = await asOwner(request);
    await page.goto("/admin/orders");
    await page.getByLabel("Email").fill(accounts[who]);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await pressSignIn(page);
    await expect(page.locator("main")).toBeVisible();
    const orders = await (await request.get("/api/v1/orders?size=3", { headers })).json().catch(() => ({}));
    const details = (orders.content ?? []).map((order: { id: string }) => `/admin/orders/${order.id}`);
    await sweep(page, who, [...admin, ...details]);
  });

test("every page a guest sees", async ({ page }) => {
  await sweep(page, "guest", guest);
});
