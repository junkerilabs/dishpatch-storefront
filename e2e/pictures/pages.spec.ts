import { mkdirSync } from "node:fs";
import { type Page, test } from "@playwright/test";

// Pictures of every admin page, before and after. Never merged.
const side = process.env.SIDE ?? "after";
const downtown = "00000000-0000-4000-8000-000000000009";
mkdirSync("pictures", { recursive: true });
test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});
const shot = async (page: Page, name: string) => {
  await page
    .waitForLoadState("networkidle", { timeout: 4000 })
    .catch(() => {});
  await page.waitForTimeout(700);
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: `pictures/${side}-${test.info().project.name}-${name}.jpg`,
    type: "jpeg",
    quality: 72,
    fullPage: true,
    scale: "css",
  });
};
const signIn = async (page: Page, path: string) => {
  await page.goto(path);
  await page.getByLabel("Email").fill("owner@demo.example");
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("heading", { level: 1 }).first().waitFor();
};
const tabs = [
  "location",
  "delivery",
  "printers",
  "stations",
  "devices",
  "tables",
  "ways-to-pay",
  "emails",
  "fees",
  "plan",
  "team",
  "security",
];
for (const tab of tabs)
  test(`settings ${tab}`, async ({ page }) => {
    await signIn(page, `/admin/settings?location=${downtown}&tab=${tab}`);
    await shot(page, `settings-${tab}`);
    if (tab === "devices") {
      await page
        .getByRole("button", { name: /^(Pair a device|Create device code)$/ })
        .click();
      await shot(page, "pair");
    }
    if (tab === "emails") {
      for (const mode of ["Test", "On", "Test only", "Live", "List only"]) {
        const one = page
          .getByRole("group", { name: "DoorDash" })
          .getByRole("button", { name: mode, exact: true });
        if (await one.count()) {
          await one.click();
          await page.waitForTimeout(500);
          await shot(page, `settings-emails-${mode.replace(" ", "-")}`);
        }
      }
      await page
        .getByRole("switch", { name: /email.*guests|guests.*email/i })
        .first()
        .click();
      await shot(page, "settings-emails-off");
    }
  });
for (const [name, path] of [
  ["dashboard", "/admin"],
  ["orders", "/admin/orders"],
  ["kitchen", "/admin/orders/kitchen"],
  ["menu", "/admin/menu"],
  ["item-new", "/admin/menu/items/new"],
  ["promos", "/admin/promos"],
  ["program", "/admin/promos/program"],
  ["reward-new", "/admin/promos/rewards/new"],
  ["code-new", "/admin/promos/codes/new"],
  ["campaign-new", "/admin/promos/campaigns/new"],
  ["members", "/admin/promos/members"],
  ["payments", "/admin/payments"],
  ["reports", "/admin/reports"],
  ["customers", "/admin/customers"],
  ["reviews", "/admin/reviews"],
  ["website", "/admin/website"],
  ["time-sheets", "/admin/time-sheets"],
  ["location-new", "/admin/settings/locations/new"],
] as const)
  test(name, async ({ page }) => {
    await signIn(page, path);
    await shot(page, name);
  });
test("email orders on, then pair", async ({ page }) => {
  await signIn(page, `/admin/settings?location=${downtown}&tab=emails`);
  const group = page.getByRole("group", { name: "DoorDash" });
  await group.getByRole("button", { name: /^(Live|On)$/ }).click();
  await page.waitForTimeout(800);
  await page.goto(`/admin/settings?location=${downtown}&tab=devices`);
  await page
    .getByRole("button", { name: /^(Pair a device|Create device code)$/ })
    .click();
  await shot(page, "pair-email-orders");
});
test("integrations", async ({ page }) => {
  test.skip(side === "before");
  await signIn(page, `/admin/settings/integrations?location=${downtown}`);
  await shot(page, "integrations");
});
test("slow dish", async ({ page }) => {
  await signIn(page, "/admin/menu");
  await page
    .getByRole("button", { name: /^(Edit|Change) category/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText(/^(Takes longer|Longer)$/).click();
  await dialog.getByRole("radio", { name: "Blue" }).check({ force: true });
  await shot(page, "slow-dish");
});
for (const [name, tab] of [
  ["orders-past", "/admin/orders?view=past"],
  ["menu-groups", "/admin/menu?view=groups"],
] as const)
  test(name, async ({ page }) => {
    await signIn(page, tab);
    await shot(page, name);
  });
test("team person", async ({ page }) => {
  await signIn(page, `/admin/settings?location=${downtown}&tab=team`);
  await page.locator('a[href*="/settings/team/"]').nth(1).click();
  await page.waitForURL(/settings\/team\//);
  await shot(page, "team-person");
});
test("one order", async ({ page }) => {
  await signIn(page, "/admin/orders");
  await page.waitForTimeout(800);
  const link = page.locator('a[href*="/admin/orders/"]:not([href*="kitchen"])');
  const to = await link.first().getAttribute("href");
  await page.goto(to ?? "/admin/orders");
  await page.getByText(/^Order #/).first().waitFor();
  await shot(page, "order");
});

test("gift cards", async ({ page }) => {
  const sum = (amount: string, count: number) => ({ amount, count });
  const card = {
    id: "00000000-0000-4000-8000-0000000000a1",
    lastFour: "D6ZL",
    balance: "4.00",
    currency: "USD",
    blocked: false,
    recipient: "Anna",
    locationId: downtown,
    soldAt: "2026-12-30T18:00:00Z",
  };
  const answers: [RegExp, unknown][] = [
    [/gift-cards\/settings/, { soldAtTills: true, takenAtTills: true }],
    [
      /gift-cards\/report/,
      {
        currency: "USD",
        sold: sum("75.00", 2),
        added: sum("10.00", 1),
        spent: sum("46.00", 3),
        putBack: sum("21.00", 1),
        paidOut: sum("5.00", 1),
        open: sum("1250.00", 31),
      },
    ],
    [
      /gift-cards(\?|$)/,
      {
        content: [card, { ...card, id: card.id.replace("a1", "a2"), lastFour: "9KTM", balance: "25.00", recipient: "Ben" }],
        page: { number: 0, size: 25, totalElements: 2, totalPages: 1 },
      },
    ],
  ];
  for (const [address, json] of answers)
    await page.route(
      (url) => url.pathname.includes("/api/") && address.test(url.href),
      async (route) => {
        if (route.request().method() === "OPTIONS") return route.continue();
        const response = await route.fetch();
        await route.fulfill({ response, status: 200, json });
      },
    );
  await signIn(page, "/admin/gift-cards");
  await shot(page, "gift-cards");
});

const patched = (page: Page, address: RegExp, change: (body: unknown) => unknown) =>
  page.route(
    (url) => url.pathname.includes("/api/") && address.test(url.href),
    async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const response = await route.fetch();
      const body = await response.json().catch(() => undefined);
      await route.fulfill({ response, status: 200, json: change(body) });
    },
  );

test("room sizes", async ({ page }) => {
  const table = (n: number, x: number, y: number, shape: string, seats: number) => ({
    id: `00000000-0000-4000-8000-0000000000b${n}`,
    name: `${n}`, x, y, shape, seats, width: 100, height: 100,
  });
  await patched(page, /dining-setup/, () => ({
    tablesOn: true,
    service: { askGuests: true, seats: true, courses: false, longAfterMinutes: 60, tooLongAfterMinutes: 90 },
    rooms: [
      {
        id: "00000000-0000-4000-8000-0000000000c1",
        name: "Dining room",
        width: 100,
        height: 100,
        tables: [
          table(1, 20, 25, "SQUARE", 4),
          table(2, 50, 25, "ROUND", 2),
          table(3, 50, 70, "RECTANGLE", 6),
        ],
      },
    ],
    courses: [],
  }));
  await patched(page, /table-sittings/, () => []);
  await signIn(page, `/admin/settings?location=${downtown}&tab=tables`);
  await shot(page, "floor-plan");
  await page.getByRole("button", { name: /^Table 1, 4 seats/ }).click();
  await shot(page, "table-size");
});

test("chilis", async ({ page }) => {
  await patched(page, /modifier-groups/, (body) => {
    const groups = (Array.isArray(body) ? body : ((body as { content?: unknown[] })?.content ?? [])) as {
      choices?: { spiceLevel?: number }[];
    }[];
    for (const { choices = [] } of groups)
      for (const [index, choice] of choices.entries()) choice.spiceLevel = index + 1;
    return body;
  });
  await signIn(page, "/admin/menu?view=groups");
  await shot(page, "chilis");
  await page.getByRole("button", { name: /^Edit\s*Paneer$/ }).first().click();
  await shot(page, "chilis-edit");
});
