import { mkdirSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { faults } from "../check-page";

const themes =
  "corner,himal,smoke,kaito,stack,table,marquee,forno,comal,saigon,tamarind,lantern,pantry,bakehouse,sprout,detour,olea,tiffin,dum,chowk".split(
    ",",
  );
const shown = ["corner", "himal", "smoke", "kaito", "stack"];
const dishes: Record<string, string> = {
  forno: "Prosciutto e rúcola",
  comal: "Tacos de piña y jalapeño",
  saigon: "Phở bò tái nạm",
  kaito: "サーモン握り Salmon nigiri",
  tamarind: "पनीर टिक्का Paneer tikka",
  lantern: "麻婆豆腐 Mapo tofu",
};
const mock = "http://localhost:4010";
const grey = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 12"><rect width="16" height="12" fill="#b9b2a6"/><path d="M0 12 6 5l4 4 2-2 4 5z" fill="#8f877a"/></svg>',
);
mkdirSync("pictures", { recursive: true });

async function toCheckout(page: Page, origin: string, dish: string) {
  await page.goto(`${origin}/menu`);
  await page.getByRole("link", { name: `Add ${dish}` }).click();
  const sheet = page.getByRole("dialog", { name: dish });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await page.goto(`${origin}/checkout`);
  await expect(
    page.getByRole("heading", { name: "Your details" }),
  ).toBeVisible();
}
async function settle(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
}

for (const theme of themes)
  for (const width of [390, 1280])
    test(`${theme} at ${width}`, async ({ browser }) => {
      const wanted = shown.includes(theme);
      const context = await browser.newContext({
        viewport: { width, height: width < 700 ? 800 : 900 },
        isMobile: width < 700,
        hasTouch: width < 700,
        deviceScaleFactor: wanted ? 2 : 1,
      });
      const page = await context.newPage();
      await page.request.post(`${mock}/test/reset`);
      await page.route("https://photos.test/**", (route) =>
        route.fulfill({ contentType: "image/svg+xml", body: grey }),
      );
      const file = (name: string) => ({
        path: `pictures/${theme}-${name}-${width}.jpg`,
        type: "jpeg" as const,
        quality: 80,
      });
      const say = (what: string, value: unknown) =>
        console.log(`@@say ${theme} ${width} ${what} ${JSON.stringify(value)}`);
      const origin = `http://${theme}-demo.localhost:3100`;
      const dish = dishes[theme] ?? "Chicken momo";

      await page.goto(`${origin}/sign-in?next=/menu`);
      const form = page.getByRole("form", { name: "Sign in" });
      await form.getByLabel("Email").fill("customer@demo.example");
      await form.getByLabel("Password", { exact: true }).fill("right");
      await form.getByRole("button", { name: "Sign in" }).click();
      await expect(page).toHaveURL(`${origin}/menu`);

      await toCheckout(page, origin, dish);
      const phone = page.getByLabel("Mobile number (optional)");
      await expect(phone).toBeVisible();
      await settle(page);
      const card = page
        .locator("section", {
          has: page.getByRole("heading", { name: "Your details" }),
        })
        .last();
      await page.screenshot({ ...file("empty"), fullPage: true });
      await card.screenshot(file("card-empty"));
      say(
        "wider than the screen",
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth + 1,
        ),
      );
      const look = (one: Element) => {
        const s = getComputedStyle(one);
        const b = one.getBoundingClientRect();
        return [
          Math.round(b.width),
          Math.round(b.height),
          s.fontFamily.slice(0, 40),
          s.fontSize,
          s.fontWeight,
          s.color,
          s.backgroundColor,
          s.borderColor,
          s.borderRadius,
        ].join(" | ");
      };
      say("phone field", await phone.evaluate(look));
      say(
        "promo field",
        await page.getByRole("textbox", { name: "Promo code" }).evaluate(look),
      );
      say("faults, empty", await faults(page));

      const place = page.getByRole("button", { name: /Place pickup order/ });
      await phone.fill("555");
      await place.click();
      await expect(page.getByText(/That number is too short/)).toBeVisible();
      await settle(page);
      await card.screenshot(file("card-wrong"));
      say("faults, wrong", await faults(page));

      await phone.fill("(217) 555-0123");
      await place.click();
      await expect(page).toHaveURL(/\/orders\//);
      await toCheckout(page, origin, dish);
      await expect(page.getByText("(217) 555-0123")).toBeVisible();
      await settle(page);
      await card.screenshot(file("card-known"));
      if (wanted) await page.screenshot({ ...file("known"), fullPage: true });
      say("faults, known", await faults(page));

      if (wanted) {
        await page.goto(`${origin}/account`);
        await expect(page.getByLabel("Mobile number (optional)")).toBeVisible();
        await settle(page);
        await page.screenshot({ ...file("account"), fullPage: true });
      }
      await context.close();
    });
