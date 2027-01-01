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
  await expect(
    page.getByRole("heading", { name: "Orders" }).first(),
  ).toBeVisible();
  const shot = async (name: string, path: string, width: number) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(path);
    await expect(
      page
        .getByText(/DEMO-\d+/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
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
  await shot("other-till-unpaid", `/admin/orders/${first(5)}`, 1280);
  const picture = (name: string) =>
    page.screenshot({
      path: `pictures/${side}-${name}.jpg`,
      type: "jpeg",
      quality: 80,
      fullPage: true,
    });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/admin/reports");
    await expect(
      page.getByRole("region", { name: "Ways to pay" }),
    ).toBeVisible();
    await page.waitForTimeout(1500);
    console.log(
      `== reports\n${(await page.locator("main").innerText()).replace(/\n+/g, " | ")}`,
    );
    await picture(`reports-${width}`);
  }
});

test("the link to another till", async ({ page }) => {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.owner);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  const picture = (name: string) =>
    page.screenshot({
      path: `pictures/${side}-${name}.jpg`,
      type: "jpeg",
      quality: 80,
      fullPage: true,
    });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/admin/settings?tab=devices");
  await page.getByRole("button", { name: "Unpair Old till" }).click();
  await page.waitForTimeout(600);
  await picture("unpair");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Unpair" })
    .click();
  await expect(
    page.getByRole("button", { name: "Unpair Old till" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Pair a device" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Counter PC");
  if (side === "after") {
    // The radio sits under its label.
    await page.getByLabel("Link to another till").check();
    await page.waitForTimeout(600);
    await picture("pair");
    await page.getByRole("button", { name: "Make a code" }).click();
    const code = page.getByRole("dialog").getByText(/^\w{5}-\w{5}$/);
    await expect(code).toBeVisible();
    const typed = await code.innerText();
    await page.waitForTimeout(600);
    await picture("pair-code");
    // The link types it, and sends an order.
    const paired = await page.request.post("/api/v1/auth/device/pairing", {
      data: { code: typed },
    });
    console.log("paired", paired.status(), Object.keys(await paired.json()));
    await page.getByRole("button", { name: "Done" }).click();
    await expect(
      page.getByRole("button", { name: "Unpair Counter PC" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Pair a device" }).click();
    await page.getByLabel("Name", { exact: true }).fill("Second PC");
    await page.getByLabel("Link to another till").check();
    await page.getByRole("button", { name: "Make a code" }).click();
    await expect(page.getByText(/already has one of these/)).toBeVisible();
    await picture("pair-second");
  } else {
    await page.waitForTimeout(600);
    await picture("pair");
  }
});

test("a locked till", async ({ page }) => {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.owner);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  const picture = (name: string) =>
    page.screenshot({
      path: `pictures/${side}-${name}.jpg`,
      type: "jpeg",
      quality: 80,
      fullPage: true,
    });
  // Five wrong PINs lock a till; its list unlocks it.
  const env = {
    ...process.env,
    BASE: "http://demo.localhost:3200",
    PW: password,
  };
  const pins = (mode: string) =>
    execFileSync("node", ["e2e/pictures/pins.mjs", mode], { env }).toString();
  console.log(pins("lock"));
  await page.goto("/admin/settings?tab=devices");
  await expect(page.getByText("Front counter")).toBeVisible();
  await page.waitForTimeout(1000);
  await picture("till-locked");
  await page.setViewportSize({ width: 390, height: 900 });
  await picture("till-locked-phone");
  await page.setViewportSize({ width: 1280, height: 900 });
  if (side === "after") {
    await page.getByRole("button", { name: "Unlock Front counter" }).click();
    await expect(
      page.getByText(/can enter PINs on Front counter/),
    ).toBeVisible();
    await expect(page.getByText(/^Locked after/)).toHaveCount(0);
    await picture("till-unlocked");
    console.log("== after unlock", pins("try"));
  }
});

test("every kind of order, from the list to its end", async ({ page }) => {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.owner);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  const made: { id: string; n: string; ch: string }[] = JSON.parse(
    readFileSync("/tmp/made.json", "utf8"),
  );
  for (const n of [1, 2, 4, 5, 6, 9]) {
    const { n: number, ch } = made[made.length - n];
    const pressed: string[] = [];
    await page.goto("/admin/orders");
    const row = page.getByRole("row").filter({ hasText: `#${number}` });
    await expect(row).toBeVisible();
    for (let i = 0; i < 5; i++) {
      // The row's button as it is now: nothing once the order is finished.
      const button = row.getByRole("button").first();
      const words = await button
        .innerText({ timeout: 1000 })
        .catch(() => undefined);
      if (!words) break;
      pressed.push(words.replace(/\s+/g, " "));
      await button.click();
      await page.waitForTimeout(1500);
    }
    const said = await page.getByText(/already moved on/).allInnerTexts();
    if (said.length > 0) pressed.push(`!! ${said.join(" ")}`);
    await page.waitForTimeout(3500);
    const left = (await row.count()) ? "still open" : "finished";
    console.log(`== steps ${number} ${ch}: ${pressed.join(" > ")} = ${left}`);
  }
});
