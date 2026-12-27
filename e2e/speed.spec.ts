import { expect, type Page, test } from "@playwright/test";

// The speed budget (DS-86). Home and menu are measured the way Lighthouse
// measures a phone: a mid-range phone is a CPU four times slower than the
// machine running the test, and a 4G line is 1.6 Mbit/s down, 750 kbit/s up
// and 150 ms there and back. The limits are Google's "good" ones.
const limits = { showsWithinMs: 2500, reactsWithinMs: 200, jumps: 0.1 };
// The most a page may send as scripts, compressed, by the time a guest has
// taken a first step. Measured at 61 kB for home and 310 kB for the menu with
// a dish open when the budget was set (Dec 2026); the room above that is for
// ordinary growth. Raise a number only with the reason in the pull request.
const scriptBudgetKb: Record<string, number> = { "/": 120, "/menu": 360 };
// Card payments, the bot check and address suggestions come from other
// companies. Only the pages that need one may load it.
const others = /stripe\.com|cloudflare\.com|googleapis\.com|gstatic\.com/;

test.skip(({ isMobile }) => !isMobile, "The budget is for a phone");
test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

type Vitals = { shown: number; jumps: number; slowest: number; moved: string };
declare global {
  interface Window {
    vitals: Vitals;
  }
}

async function onAPhone(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  // SPEED_CPU makes the phone slower still, to try a page on a slow machine.
  await session.send("Emulation.setCPUThrottlingRate", {
    rate: Number(process.env.SPEED_CPU ?? 4),
  });
  await page.addInitScript(() => {
    window.vitals = { shown: 0, jumps: 0, slowest: 0, moved: "" };
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        window.vitals.shown = Math.max(window.vitals.shown, entry.startTime);
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
        sources: { node: Node | null }[];
      })[]) {
        if (entry.hadRecentInput) continue;
        window.vitals.jumps += entry.value;
        // What moved and when, so a failure says where to look.
        if (entry.value >= 0.01)
          window.vitals.moved += ` [${Math.round(entry.startTime)} ms, ${entry.value.toFixed(3)}: ${entry.sources
            .slice(0, 3)
            .map(({ node }) =>
              node instanceof Element
                ? `${node.tagName.toLowerCase()} "${(node.textContent ?? "").trim().slice(0, 30)}"`
                : `text "${(node?.textContent ?? "").trim().slice(0, 30)}"`,
            )
            .join(", ")}]`;
      }
    }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        interactionId: number;
      })[])
        if (entry.interactionId)
          window.vitals.slowest = Math.max(
            window.vitals.slowest,
            entry.duration,
          );
    }).observe({
      type: "event",
      buffered: true,
      durationThreshold: 16,
    } as PerformanceObserverInit);
  });
}

const scriptsKb = (page: Page) =>
  page.evaluate(() =>
    Math.round(
      (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
        .filter((entry) => entry.initiatorType === "script")
        .reduce((sum, entry) => sum + entry.transferSize, 0) / 1024,
    ),
  );

for (const path of ["/", "/menu"]) {
  test(`${path} shows, reacts and stays still within the budget`, async ({
    page,
  }, testInfo) => {
    await onAPhone(page);
    await page.goto(path, { waitUntil: "networkidle" });
    // Something a guest does first: go to the menu, or open a dish. A
    // reaction quicker than 16 ms is not reported by the browser and reads 0.
    const first =
      path === "/menu"
        ? page.getByRole("link", { name: "Add Chicken momo" })
        : page.getByRole("link", { name: /menu/i }).first();
    // The browser has said what the main content was before the guest acts.
    await page.waitForFunction(() => window.vitals.shown > 0);
    await first.click();
    await page.waitForTimeout(600);
    const vitals = await page.evaluate(() => window.vitals);
    const kb = await scriptsKb(page);
    testInfo.annotations.push({
      type: "speed",
      description: `${path}: shown ${Math.round(vitals.shown)} ms, slowest reaction ${vitals.slowest} ms, jumps ${vitals.jumps.toFixed(3)}${vitals.moved}, scripts ${kb} kB`,
    });
    console.log(testInfo.annotations.at(-1)?.description);
    expect(vitals.shown, "main content shown").toBeGreaterThan(0);
    expect(vitals.shown, "main content shown").toBeLessThanOrEqual(
      limits.showsWithinMs,
    );
    expect(vitals.slowest, "slowest reaction").toBeLessThanOrEqual(
      limits.reactsWithinMs,
    );
    expect(vitals.jumps, "layout jumps").toBeLessThanOrEqual(limits.jumps);
    expect(kb, "scripts, in kB").toBeLessThanOrEqual(scriptBudgetKb[path] ?? 0);
  });
}

test("pages that take no payment load nothing from other companies", async ({
  page,
}) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (others.test(new URL(request.url()).hostname)) asked.push(request.url());
  });
  for (const path of ["/", "/menu", "/cart", "/locations"]) {
    await page.goto(path, { waitUntil: "networkidle" });
    expect(asked, `${path} asked another company for something`).toEqual([]);
  }
  // A dish's sheet is part of the menu.
  await page.goto("/menu");
  await page.getByRole("link", { name: "Add Chicken momo" }).click();
  await expect(
    page.getByRole("dialog", { name: "Chicken momo" }),
  ).toBeVisible();
  expect(asked).toEqual([]);
});

// A font that comes late is drawn over text that is already there. The page
// may not move by more than the limit when that happens, on any machine.
for (const path of ["/", "/menu"]) {
  test(`${path} stays still when its fonts come late`, async ({ page }) => {
    await onAPhone(page);
    await page.route("**/*.woff2", async (route) => {
      await new Promise((done) => setTimeout(done, 1500));
      await route.continue();
    });
    await page.goto(path, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    const vitals = await page.evaluate(() => window.vitals);
    expect(vitals.jumps, `layout jumps${vitals.moved}`).toBeLessThanOrEqual(
      limits.jumps,
    );
  });
}
