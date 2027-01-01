import { type Page, test } from "@playwright/test";

// Pictures only, never merged: the new admin pages, with the test restaurant.
const downtown = "00000000-0000-4000-8000-000000000009";
const sizes = { computer: [1280, 900], phone: [390, 844] } as const;
type Shot = [name: string, path: string, act?: (page: Page) => Promise<void>];
const shots: Shot[] = [
  ["dashboard", "/admin?"],
  ["orders-open", "/admin/orders?"],
  ["orders-past", "/admin/orders?view=past&days=30&"],
  ["orders-search", "/admin/orders?view=past&days=30&q=asha&"],
  ["menu", "/admin/menu?"],
  [
    "menu-chosen",
    "/admin/menu?",
    async (page) => {
      await page.getByRole("button", { name: /^All dishes/ }).click();
      await page.getByRole("checkbox", { name: "Choose Chicken momo" }).check();
      await page.getByRole("checkbox", { name: "Choose Thali plate" }).check();
    },
  ],
  ["menu-sold-out", "/admin/menu?view=sold-out&"],
  [
    "menu-order",
    "/admin/menu?",
    async (page) => {
      const link = page.getByRole("button", { name: "Change order" });
      if (await link.isVisible()) return link.click();
      await page.getByRole("button", { name: "More for Mains" }).click();
      await page.getByRole("menuitem", { name: "Change order" }).click();
    },
  ],
  ["reports", "/admin/reports?"],
];
async function shoot(page: Page, name: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  // The live list keeps its connection open, so the network is never idle.
  await page.waitForTimeout(1800);
  const full = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({
    width,
    height: Math.min(Math.max(full, height), 2600),
  });
  await page.waitForTimeout(700);
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  console.log(`@@size ${name} ${full} too wide by ${wide}`);
  await page.screenshot({
    path: `pictures/${name}.jpg`,
    type: "jpeg",
    quality: 80,
  });
}
for (const [size, [width, height]] of Object.entries(sizes))
  test(`${size}`, async ({ browser, request }) => {
    test.setTimeout(240_000);
    await request.post("http://localhost:4010/test/reset");
    await request.post("http://localhost:4010/test/past-orders");
    await request.post("http://localhost:4010/test/new-order", {
      data: { downtown: true, minutesAgo: 12 },
    });
    await request.post("http://localhost:4010/test/printer-goes-offline");
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 2,
      baseURL: "http://demo.localhost:3100",
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => console.log("@@problem", error.message));
    await page.goto("/admin");
    await page.getByLabel("Email").fill("owner@demo.example");
    await page.getByLabel("Password").fill("right");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: "Dashboard" }).waitFor();
    for (const [name, path, act] of shots) {
      await page.setViewportSize({ width, height });
      await page.goto(`${path}location=${downtown}`);
      await page.getByRole("heading", { level: 1 }).first().waitFor();
      await page.waitForTimeout(1200);
      await act?.(page);
      await shoot(page, `${name}-${size}`, width, height);
    }
  });
