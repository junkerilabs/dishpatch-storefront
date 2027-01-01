import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { accounts, password, pressSignIn } from "../local/backend";

// Pictures of picking a day and a time, before and after. Never merged.
const side = process.env.SIDE === "before" ? "before" : "after";
const after = side === "after";
const themes = ["HIMAL", "TABLE", "KAITO"];
const sizes = [
  { as: "computer", width: 1280, height: 900 },
  { as: "phone", width: 390, height: 844 },
];
const sql = (statement: string) =>
  execFileSync(
    "docker",
    [
      "compose",
      "exec",
      "-T",
      "postgres",
      "psql",
      "-U",
      "dishpatch",
      "-d",
      "dishpatch",
      "-v",
      "ON_ERROR_STOP=1",
      "-tAc",
      statement,
    ],
    { cwd: "backend" },
  )
    .toString()
    .trim();

let days: { id: string; holiday: string; full: string; lastOrder: string };
const problems: string[] = [];

async function shot(page: Page, name: string, of?: Locator) {
  await page.waitForTimeout(700);
  const wide = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  if (wide > 0) problems.push(`${name}: the page is ${wide}px too wide`);
  if (after) {
    // A day or a time a thumb can hit, and nothing cut off.
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("[data-day]")]
        .filter((one) => one.offsetParent && one.tagName === "BUTTON")
        .map((one) => one.getBoundingClientRect())
        .filter((box) => box.width < 36 || box.height < 36)
        .map((box) => `${Math.round(box.width)}x${Math.round(box.height)}`)
        .slice(0, 2),
    );
    if (small.length) problems.push(`${name}: small days ${small.join(" ")}`);
  }
  await (of ?? page).screenshot({
    path: `pictures/${side}-${name}.jpg`,
    type: "jpeg",
    quality: 72,
    ...(of ? {} : { fullPage: true }),
  } as Parameters<Page["screenshot"]>[0]);
}

const sayOptions = async (name: string, select: Locator) =>
  console.log(
    `== ${name}: ${await select.locator("option").count()} lines in the list`,
  );

/** One fault must not cost the other pictures. */
async function part(name: string, does: () => Promise<unknown>) {
  try {
    await does();
  } catch (error) {
    problems.push(
      `${name}: ${String(error).split("\n").slice(0, 6).join(" / ")}`,
    );
  }
}

test.beforeAll(() => {
  mkdirSync("pictures", { recursive: true });
  const said = execFileSync("node", ["e2e/pictures/setup.mjs"], {
    env: {
      ...process.env,
      BASE: "http://demo.localhost:3200",
      E2E_SEED_PASSWORD: password,
    },
  }).toString();
  console.log(said);
  days = JSON.parse(said.trim().split("\n").at(-1) ?? "{}");
});

test.afterAll(() => {
  console.log(
    problems.length ? `@@problems\n${problems.join("\n")}` : "@@problems none",
  );
});

for (const theme of themes)
  test(`guests in ${theme}`, async ({ page }) => {
    sql(`insert into site_designs(id,tenant_id,theme,header,top,footer,draft,published,changed_at,changed_by,changed_by_operator)
      select gen_random_uuid(), id, '${theme}','CLASSIC','STILL_PHOTO','SIMPLE','{}','{}',now(),gen_random_uuid(),true from tenants where slug='demo'
      on conflict (tenant_id) do update set theme='${theme}'`);
    const low = theme.toLowerCase();
    await expect(async () => {
      await page.goto("/reserve");
      await expect(
        page.locator(`[data-theme="${theme}"]`).first(),
      ).toBeAttached({ timeout: 2_000 });
    }).toPass({ timeout: 60_000 });
    const menu = await (
      await page.request.get(`/api/v1/locations/${days.id}/menu`)
    ).json();
    const dish = menu.categories
      .flatMap(
        (c: { items?: { modifierGroups?: unknown[] }[] }) => c.items ?? [],
      )
      .find(
        (i: { available: boolean; modifierGroups?: unknown[] }) =>
          i.available && !i.modifierGroups?.length,
      );
    await page.goto(`/menu?item=${dish.id}`);
    await page
      .getByRole("dialog", { name: dish.name })
      .getByRole("button", { name: /Add to order/ })
      .click();

    for (const { as, width, height } of sizes) {
      await page.setViewportSize({ width, height });
      await part(`reserve ${low} ${as}`, async () => {
        await page.goto("/reserve");
        const form = page.getByRole("form", { name: "Book a table" });
        await expect(
          form
            .getByRole("button", { name: "5:00 pm" })
            .or(form.getByText("5:00 pm"))
            .first(),
        ).toBeVisible();
        // The month is asked for a few days at a time.
        if (after) await page.waitForTimeout(3_500);
        await shot(page, `reserve-${low}-${as}`);
        if (after) {
          const date = form.getByRole("textbox", { name: /^Date/ });
          const typed = (day: string) =>
            `${day.slice(5, 7)}/${day.slice(8)}/${day.slice(0, 4)}`;
          await date.fill(typed(days.holiday));
          await expect(form.getByText(/^No tables are open/)).toBeVisible();
          await shot(page, `typed-closed-${low}-${as}`, form);
          const open = new Date(`${days.full}T12:00:00Z`);
          open.setUTCDate(open.getUTCDate() + 4);
          await date.fill(typed(open.toISOString().slice(0, 10)));
          await expect(
            form.getByText(
              /^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day, January 8$/,
            ),
          ).toBeVisible();
          await shot(page, `typed-${low}-${as}`, form);
          await form
            .getByRole("button", { name: "Go to the Next Month" })
            .click();
          await page.waitForTimeout(3_000);
          await shot(page, `reserve-next-month-${low}-${as}`, form);
        }
      });

      await part(`checkout ${low} ${as}`, async () => {
        await page.goto("/checkout");
        const checkout = page.getByRole("form", { name: "Checkout" });
        await checkout.getByRole("button", { name: "Change the time" }).click();
        if (after)
          await expect(
            checkout.getByRole("group", { name: "Time", exact: true }),
          ).toBeVisible();
        else {
          await expect(checkout.getByLabel("Time")).toBeEnabled();
          await sayOptions(
            `${theme} checkout, times`,
            checkout.getByLabel("Time"),
          );
          await sayOptions(
            `${theme} checkout, days`,
            checkout.getByLabel("Day"),
          );
        }
        await page.waitForTimeout(after ? 1_500 : 300);
        await shot(page, `checkout-${low}-${as}`);
        if (after) {
          await checkout
            .getByRole("group", { name: "Time", exact: true })
            .getByRole("button")
            .nth(1)
            .click();
          await shot(page, `checkout-chosen-${low}-${as}`);
        }
      });

      await part(`menu ${low} ${as}`, async () => {
        await page.goto("/menu");
        if (after) {
          await page
            .getByRole("button", { name: /^Pickup time/ })
            .filter({ visible: true })
            .click();
          const sheet = page.getByRole("dialog", { name: "Pickup time" });
          await expect(
            sheet.getByRole("group", { name: "Time", exact: true }),
          ).toBeVisible();
          await page.waitForTimeout(1_500);
          await shot(page, `menu-${low}-${as}`, sheet);
        } else await shot(page, `menu-${low}-${as}`, page.locator("body"));
      });
      await part(`details ${low} ${as}`, async () => {
        await page.goto("/menu?order=pickup");
        const details = page.getByRole("dialog", { name: "Order details" });
        await expect(details).toBeVisible();
        if (after) {
          await details.getByText("Schedule pickup", { exact: true }).click();
          await expect(
            details.getByRole("group", { name: "Time", exact: true }),
          ).toBeVisible();
          await page.waitForTimeout(1_500);
        }
        await shot(page, `details-${low}-${as}`, details);
      });
    }
  });

test("staff move an order", async ({ page }) => {
  const times = (
    await (
      await page.request.get(
        `/api/v1/locations/${days.id}/order-times?fulfillment=PICKUP&date=${days.lastOrder}`,
      )
    ).json()
  ).times as string[];
  const made = execFileSync("node", ["e2e/pictures/order.mjs"], {
    env: {
      ...process.env,
      BASE: "http://demo.localhost:3200",
      AT: times[4],
      LOCATION: days.id,
    },
  })
    .toString()
    .trim();
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.owner);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  await expect(
    page.getByRole("heading", { name: "Orders" }).first(),
  ).toBeVisible();
  for (const { as, width, height } of sizes) {
    await page.setViewportSize({ width, height });
    await page.goto(`/admin/orders/${made}`);
    await page.getByRole("button", { name: "Change time" }).click();
    const dialog = page
      .getByRole("alertdialog")
      .or(page.getByRole("dialog"))
      .first();
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(2_500);
    await shot(page, `staff-${as}`, page.locator("body"));
    await page.keyboard.press("Escape");
  }
});
