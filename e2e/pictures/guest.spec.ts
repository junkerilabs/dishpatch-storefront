import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { accounts, password, pressSignIn } from "../local/backend";

const side = process.env.SIDE;
test("orders from every source", async ({ page }) => {
  const said = execFileSync("node", ["e2e/pictures/orders.mjs"], {
    env: {
      ...process.env,
      BASE: "http://demo.localhost:3200",
      PW: password,
      FIELDS:
        "name,address,phone,email,description,timeZone,taxRate,restaurantFee,deliveryFee,minOrderAmount,pickupMinOrderAmount,deliveryMinOrderAmount,preparationMinutes,pickupPreparationMinutes,deliveryPreparationMinutes,lastOrderBufferMinutes,acceptsPickup,acceptsDelivery,acceptingOrders,autoAcceptOrders,cateringInquiries",
    },
  }).toString();
  console.log(said);
  const made: { id: string; n: string; ch: string }[] = JSON.parse(
    readFileSync("/tmp/made.json", "utf8"),
  );
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.owner);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  await expect(page.getByRole("heading", { name: "Orders" }).first()).toBeVisible();
  const shot = async (name: string, path: string, width: number) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(path);
    await expect(page.getByText(/DEMO-\d+/).filter({ visible: true }).first()).toBeVisible();
    await page.waitForTimeout(1500);
    console.log(
      `== ${name}\n${(await page.locator("main").innerText()).replace(/\n+/g, " | ")}`,
    );
    await page.screenshot({
      path: `pictures/${side}-${name}.jpg`,
      type: "jpeg",
      quality: 80,
      fullPage: true,
    });
  };
  await shot("list", "/admin/orders", 1280);
  await shot("list-phone", "/admin/orders", 390);
  await shot("kitchen", "/admin/orders/kitchen", 1280);
  // The list is newest first, so the first made of each is the last found.
  const first = (n: number) => made[made.length - n].id;
  await shot("till", `/admin/orders/${first(1)}`, 1280);
  await shot("till-table", `/admin/orders/${first(2)}`, 1280);
  await shot("till-named", `/admin/orders/${first(3)}`, 1280);
  await shot("other-till", `/admin/orders/${first(4)}`, 1280);
  await shot("doordash", `/admin/orders/${first(6)}`, 1280);
  await shot("grubhub", `/admin/orders/${first(7)}`, 1280);
  await shot("deleted", `/admin/orders/${first(10)}`, 1280);
  await shot("till-phone", `/admin/orders/${first(1)}`, 390);
});
