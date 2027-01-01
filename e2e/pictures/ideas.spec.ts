import { type Page, test } from "@playwright/test";

// Pictures only, never merged: three drawn ideas, and the pages as they are.
const downtown = "00000000-0000-4000-8000-000000000009";
const sizes = { computer: [1280, 900], phone: [390, 844] } as const;
const shots: [string, string][] = [
  ["home-idea", "/admin?idea=1&"],
  ["home-now", "/admin?"],
  ["orders-idea", "/admin/orders?idea=1&"],
  ["orders-search-idea", "/admin/orders?idea=1&q=asha&"],
  ["orders-now", "/admin/orders?"],
  ["menu-idea", "/admin/menu?idea=1&"],
  ["menu-now", "/admin/menu?"],
  ["customers-now", "/admin/customers?"],
  ["reviews-now", "/admin/reviews?"],
  ["reports-now", "/admin/reports?"],
  ["payments-now", "/admin/payments?"],
  ["settings-now", "/admin/settings?"],
  ["promos-now", "/admin/promos?"],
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
    quality: name.includes("idea") ? 88 : 55,
  });
}
for (const [size, [width, height]] of Object.entries(sizes))
  test(`${size}`, async ({ browser, request }) => {
    test.setTimeout(240_000);
    await request.post("http://localhost:4010/test/reset");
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
    for (const [name, path] of shots) {
      await page.setViewportSize({ width, height });
      await page.goto(`${path}location=${downtown}`);
      await page.getByRole("heading", { level: 1 }).first().waitFor();
      await shoot(page, `${name}-${size}`, width, height);
    }
  });
