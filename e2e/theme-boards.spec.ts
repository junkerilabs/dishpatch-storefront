// Every guest page in each of the later themes: checked for accessibility in
// that theme's colours, and, when the design boards are at hand, saved beside
// its board at this width.
import { existsSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { besideBoard, boardsDir, hasBoard } from "./boards";
import { checkPage, watch } from "./check-page";

const themes = [
  "marquee",
  "stack",
  "smoke",
  "forno",
  "comal",
  "saigon",
  "kaito",
  "tamarind",
  "lantern",
  "pantry",
  "bakehouse",
  "sprout",
  "detour",
  "olea",
  "tiffin",
  "dum",
  "chowk",
];
/** The first dish, which some test restaurants name with accented letters. */
const dishes: Record<string, string> = {
  forno: "Prosciutto e rúcola",
  comal: "Tacos de piña y jalapeño",
  saigon: "Phở bò tái nạm",
  kaito: "サーモン握り Salmon nigiri",
  tamarind: "पनीर टिक्का Paneer tikka",
  lantern: "麻婆豆腐 Mapo tofu",
};
/**
 * A page with a dish named in another script, and the font file the browser
 * must fetch for it. A browser fetches one only when the page has such
 * letters and the font has them.
 */
const scripts: Record<string, { page: string; font: RegExp }> = {
  saigon: { page: "menu", font: /-vietnamese-/ },
  kaito: { page: "menu", font: /zen-kaku-gothic-new-\d+-/ },
  tamarind: { page: "menu", font: /hind-devanagari-/ },
  lantern: { page: "home", font: /noto-serif-sc-\d+-/ },
};
const dishOf = (theme: string) => dishes[theme] ?? "Chicken momo";
const mock = "http://localhost:4010";
const site = (theme: string, restaurant = "demo") =>
  `http://${theme}-${restaurant}.localhost:3100`;
const onePixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

const nearest: Record<string, string[]> = {
  top0: ["hero", "h1"],
  top1: ["h0", "g0", "d1"],
  top2: ["h2", "g1", "d2"],
  story: ["story", "d4", "d3"],
  g0: ["g0", "h0", "d0"],
  g1: ["g1", "h2", "d1"],
  g2: ["g2", "d2"],
  d3: ["d3", "d1"],
};

test.beforeEach(async ({ request, page }) => {
  await request.post(`${mock}/test/reset`);
  // The test restaurant's photos: the boards' own where they are at hand.
  await page.route("https://photos.test/**", (route) => {
    // The boards name their photos in more than one way, and no theme has
    // every one: take the nearest there is.
    const [theme, part] = path
      .basename(new URL(route.request().url()).pathname, ".jpg")
      .split("-");
    const file = [...(nearest[part] ?? [part]), "hero", "h1", "d0"]
      .map((each) =>
        path.join(boardsDir(), "..", "photos", `${theme}-${each}.jpg`),
      )
      .find((each) => boardsDir() && existsSync(each));
    return file
      ? route.fulfill({ path: file })
      : route.fulfill({ contentType: "image/png", body: onePixel });
  });
});

async function addDish(page: Page, origin: string, dish: string) {
  await page.goto(`${origin}/menu`);
  await page.getByRole("link", { name: `Add ${dish}` }).click();
  const sheet = page.getByRole("dialog", { name: dish });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
}
async function signIn(page: Page, origin: string, next: string) {
  await page.goto(`${origin}/sign-in?next=${next}`);
  const form = page.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill("customer@demo.example");
  await form.getByLabel("Password", { exact: true }).fill("right");
  await form.getByRole("button", { name: "Sign in" }).click();
}
const title = (page: Page, name: string | RegExp) =>
  expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

/** Each page: how to reach it, its board, and whether the whole page counts. */
const pages: {
  name: string;
  board: string;
  fullPage?: boolean;
  open: (page: Page, theme: string) => Promise<void>;
}[] = [
  {
    name: "home",
    board: "",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/`);
      await title(page, "Folded by hand, every morning");
    },
  },
  {
    name: "menu",
    board: "Order",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/menu`);
      await expect(
        page.getByRole("link", { name: `Add ${dishOf(theme)}` }),
      ).toBeVisible();
    },
  },
  {
    name: "item",
    board: "Item",
    fullPage: false,
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/menu`);
      await page
        .getByRole("link", { name: "Choose options for Thali plate" })
        .click();
      const sheet = page.getByRole("dialog", { name: "Thali plate" });
      await expect(sheet).toBeVisible();
      // The dish's name starts below its photo, never under it.
      const photo = await sheet.locator(".sf-slot").boundingBox();
      const name = await sheet
        .getByRole("heading", { name: "Thali plate" })
        .boundingBox();
      expect(name?.y).toBeGreaterThanOrEqual(
        (photo?.y ?? 0) + (photo?.height ?? 0),
      );
    },
  },
  {
    name: "cart",
    board: "CartPage",
    open: async (page, theme) => {
      await addDish(page, site(theme), dishOf(theme));
      await page.goto(`${site(theme)}/cart`);
      await expect(
        page.getByRole("link", { name: "Go to checkout" }),
      ).toBeVisible();
    },
  },
  {
    name: "checkout",
    board: "Checkout",
    open: async (page, theme) => {
      await addDish(page, site(theme), dishOf(theme));
      await page.goto(`${site(theme)}/checkout`);
      await page.getByLabel("Full name").fill("Asha Rai");
      await page.getByLabel("Email", { exact: true }).fill("asha@example.test");
      await page.getByLabel("Mobile number").fill("+12175550123");
    },
  },
  {
    name: "track",
    board: "Track",
    open: async (page, theme) => {
      await addDish(page, site(theme), dishOf(theme));
      await page.goto(`${site(theme)}/checkout`);
      await page.getByLabel("Full name").fill("Asha Rai");
      await page.getByLabel("Email", { exact: true }).fill("asha@example.test");
      await page.getByLabel("Mobile number").fill("+12175550123");
      await page.getByRole("button", { name: /Place pickup order/ }).click();
      await title(page, "Your order is confirmed");
    },
  },
  {
    name: "auth",
    board: "Auth",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/sign-in`);
      await expect(page.getByRole("form", { name: "Sign in" })).toBeVisible();
    },
  },
  {
    name: "register",
    board: "Register",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/register`);
      await expect(
        page.getByRole("form", { name: "Create an account" }),
      ).toBeVisible();
    },
  },
  {
    name: "forgot",
    board: "Forgot",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/forgot-password`);
      await expect(page.getByLabel("Email")).toBeVisible();
    },
  },
  {
    name: "account",
    board: "Account",
    open: async (page, theme) => {
      await signIn(page, site(theme, "lotus"), "/account");
      await title(page, "Your account");
      await expect(page.getByLabel("Full name").first()).toBeVisible();
    },
  },
  {
    name: "orders",
    board: "Orders",
    open: async (page, theme) => {
      await signIn(page, site(theme), "/account/orders");
      await title(page, /orders/i);
      await expect(
        page.getByRole("region", { name: "Past orders" }),
      ).toBeVisible();
    },
  },
  {
    name: "contact",
    board: "Contact",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/contact`);
      await title(page, "Get in touch");
    },
  },
  {
    name: "reserve",
    board: "Reserve",
    open: async (page, theme) => {
      await page.goto(`${site(theme, "lotus")}/reserve`);
      await expect(page.getByRole("button", { name: "7:00 pm" })).toBeVisible();
    },
  },
  {
    name: "locate",
    board: "Locate",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/locations`);
      await expect(
        page.getByRole("radio", { name: /Riverside/ }),
      ).toBeVisible();
    },
  },
  {
    name: "popup",
    board: "Popup",
    fullPage: false,
    open: async (page, theme) => {
      await page.request.post(`${mock}/test/announcements`, {
        data: [
          {
            id: "00000000-0000-4000-8000-000000000501",
            type: "OFFER",
            placement: "EVERY_PAGE",
            frequency: "ONCE_PER_VISIT",
            priority: 5,
            title: "Momo Monday: two plates for $18",
            body: "Any two momo plates, steamed, fried or jhol.",
            promoCode: "MOMO18",
            button: { label: "Add to my order", path: "/menu" },
          },
          {
            id: "00000000-0000-4000-8000-000000000503",
            type: "BAR",
            placement: "EVERY_PAGE",
            frequency: "ONCE_PER_DAY",
            title: "Free delivery this weekend on orders over $25.",
            button: { label: "Order now", path: "/menu" },
          },
        ],
      });
      await page.goto(`${site(theme)}/`);
      await expect(
        page.getByRole("dialog", { name: /Momo Monday/ }),
      ).toBeVisible();
    },
  },
];

for (const theme of themes)
  for (const { name, board, fullPage = true, open } of pages)
    test(`the ${name} page in the ${theme} theme`, async ({
      page,
      browser,
    }) => {
      const problems = watch(page);
      const fonts: string[] = [];
      const scriptSheets: string[] = [];
      page.on("request", (request) => {
        if (request.resourceType() === "font") fonts.push(request.url());
        if (request.url().endsWith("-scripts.css"))
          scriptSheets.push(request.url());
      });
      await open(page, theme);
      await page.evaluate(() => document.fonts.ready);
      const script = scripts[theme];
      if (script?.page === name) {
        await expect
          .poll(() => fonts.some((url) => script.font.test(url)))
          .toBe(true);
        await page.evaluate(() => document.fonts.ready);
      }
      // The long list of Japanese or Chinese font files is for a page with
      // such letters only. The sign-in and register pages have none.
      if (name === "auth" || name === "register")
        expect(scriptSheets).toEqual([]);
      // A pop-up takes the theme's panel corner. A theme with pill-shaped
      // buttons must not turn it into an oval.
      if (name === "item" || name === "popup")
        expect(
          await page
            .getByRole("dialog")
            .evaluate(
              (dialog) =>
                getComputedStyle(dialog).borderTopLeftRadius ===
                getComputedStyle(dialog).getPropertyValue("--sf-r").trim(),
            ),
        ).toBe(true);
      await checkPage(page, `${theme}-${name}`, fullPage);
      const itsBoard = `Theme${theme.charAt(0).toUpperCase()}${theme.slice(1)}${board}`;
      if (boardsDir() && hasBoard(itsBoard))
        await besideBoard(browser, page, itsBoard, `${theme}-${name}`);
      expect(problems).toEqual([]);
    });
