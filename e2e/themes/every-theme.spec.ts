// DS-83: every storefront page, in every theme, at five widths. Each page is
// opened, checked for anything wider than the screen, and photographed for
// the gallery. Each theme also places an order, pays by card and follows it.
// See playwright.themes.config.ts for how to run it, or one theme of it.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { boardsDir } from "../boards";
import { faults } from "../check-page";
import { walk } from "../keyboard";
import { standInForStripe } from "../stripe-stand-in";
import { type Finding, galleryDir } from "./gallery";

const every = [
  "himal",
  "corner",
  "table",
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
const asked = (name: string) =>
  process.env[name]
    ?.split(",")
    .map((one) => one.trim().toLowerCase())
    .filter(Boolean);
const themes = asked("THEME") ?? every;
const widths = (asked("WIDTHS") ?? ["360", "390", "768", "1280", "1920"]).map(
  Number,
);
for (const theme of themes)
  if (!every.includes(theme)) throw new Error(`No theme named ${theme}.`);

// A real page has one header and one main heading. The pages that show every
// header, top and footer side by side have many.
const oneAPage = [
  "landmark-unique",
  "landmark-no-duplicate-banner",
  "landmark-banner-is-top-level",
  "landmark-no-duplicate-contentinfo",
  "landmark-contentinfo-is-top-level",
];
const partsPages = new Map(
  ["headers", "tops", "footers"].map((part) => [`every-${part}`, oneAPage]),
);

/** The first dish, which some test restaurants name with accented letters. */
const dishes: Record<string, string> = {
  forno: "Prosciutto e rúcola",
  comal: "Tacos de piña y jalapeño",
  saigon: "Phở bò tái nạm",
  kaito: "サーモン握り Salmon nigiri",
  tamarind: "पनीर टिक्का Paneer tikka",
  lantern: "麻婆豆腐 Mapo tofu",
};
const mock = "http://localhost:4010";
const site = (theme: string, restaurant = "demo") =>
  `http://${theme}-${restaurant}.localhost:3100`;
const grey = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 12"><rect width="16" height="12" fill="#b9b2a6"/><path d="M0 12 6 5l4 4 2-2 4 5z" fill="#8f877a"/></svg>',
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
  // The test restaurant's photos: the boards' own where they are at hand,
  // and a plain grey picture where they are not.
  await page.route("https://photos.test/**", (route) => {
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
      : route.fulfill({ contentType: "image/svg+xml", body: grey });
  });
});

async function addDish(page: Page, origin: string, dish: string) {
  await page.goto(`${origin}/menu`);
  await page.getByRole("link", { name: `Add ${dish}` }).click();
  const sheet = page.getByRole("dialog", { name: dish });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
}
async function fillGuest(page: Page) {
  await page.getByLabel("Full name").fill("Asha Rai");
  await page.getByLabel("Email", { exact: true }).fill("asha@example.test");
  await page.getByLabel("Mobile number").fill("+12175550123");
}
async function signIn(page: Page, origin: string, next: string) {
  await page.goto(`${origin}/sign-in?next=${next}`);
  const form = page.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill("customer@demo.example");
  await form.getByLabel("Password", { exact: true }).fill("right");
  await form.getByRole("button", { name: "Sign in" }).click();
}
const h1 = (page: Page, name?: string | RegExp, timeout?: number) =>
  expect(page.getByRole("heading", { level: 1, name }).first()).toBeVisible({
    timeout,
  });

type Open = (page: Page, theme: string) => Promise<void>;
/** Every page a guest can reach, and how to reach it. */
const pages: { name: string; fullPage?: boolean; open: Open }[] = [
  {
    name: "home",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/`);
      await h1(page);
    },
  },
  {
    name: "menu",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/menu`);
      await h1(page, /menu$/);
    },
  },
  {
    name: "dish",
    fullPage: false,
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/menu`);
      await page
        .getByRole("link", { name: "Choose options for Thali plate" })
        .click();
      await expect(
        page.getByRole("dialog", { name: "Thali plate" }),
      ).toBeVisible();
    },
  },
  {
    name: "order-details",
    fullPage: false,
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/menu?order=delivery`);
      await expect(page.getByRole("dialog")).toBeVisible();
    },
  },
  {
    name: "cart",
    open: async (page, theme) => {
      await addDish(page, site(theme), dishes[theme] ?? "Chicken momo");
      await page.goto(`${site(theme)}/cart`);
      await expect(
        page.getByRole("link", { name: /Go to checkout/ }),
      ).toBeVisible();
    },
  },
  {
    name: "checkout",
    open: async (page, theme) => {
      await addDish(page, site(theme), dishes[theme] ?? "Chicken momo");
      await page.goto(`${site(theme)}/checkout`);
      await fillGuest(page);
    },
  },
  {
    name: "order-tracking",
    open: async (page, theme) => {
      await addDish(page, site(theme), dishes[theme] ?? "Chicken momo");
      await page.goto(`${site(theme)}/checkout`);
      await fillGuest(page);
      await page.getByRole("button", { name: /Place pickup order/ }).click();
      await h1(page, "Your order is confirmed");
    },
  },
  {
    name: "order-cancelled",
    open: async (page, theme) => {
      await addDish(page, site(theme), dishes[theme] ?? "Chicken momo");
      await page.goto(`${site(theme)}/checkout`);
      await fillGuest(page);
      await page.getByRole("button", { name: /Place pickup order/ }).click();
      await h1(page, "Your order is confirmed");
      await page.request.post(`${mock}/test/guest-order`, {
        data: {
          status: "CANCELLED",
          changedBy: "00000000-0000-4000-8000-000000000777",
          reason: "We ran out of this dish before we could start your order.",
        },
      });
      // The page asks for the order's news every five seconds.
      await h1(page, "This order was cancelled", 15_000);
    },
  },
  {
    name: "find-order",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/orders/lookup`);
      await h1(page, "Find your order");
    },
  },
  {
    name: "sign-in",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/sign-in`);
      await expect(page.getByRole("form", { name: "Sign in" })).toBeVisible();
    },
  },
  {
    name: "register",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/register`);
      await expect(
        page.getByRole("form", { name: "Create an account" }),
      ).toBeVisible();
    },
  },
  {
    name: "forgot-password",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/forgot-password`);
      await h1(page, "Forgot your password?");
    },
  },
  {
    name: "reset-password",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/reset-password?token=good-token`);
      await h1(page, "Choose a new password");
    },
  },
  {
    name: "email-confirmed",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/verify-email?token=good-token`);
      await h1(page, "Your email is confirmed");
    },
  },
  {
    name: "account",
    open: async (page, theme) => {
      await signIn(page, site(theme, "lotus"), "/account");
      await h1(page, "Your account");
    },
  },
  {
    name: "account-orders",
    open: async (page, theme) => {
      await signIn(page, site(theme), "/account/orders");
      await expect(
        page.getByRole("region", { name: "Past orders" }),
      ).toBeVisible();
    },
  },
  {
    name: "account-rewards",
    open: async (page, theme) => {
      await signIn(page, site(theme), "/account/rewards");
      await h1(page);
      await page.waitForLoadState("networkidle");
    },
  },
  {
    name: "contact",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/contact`);
      await h1(page, "Get in touch");
    },
  },
  {
    name: "reserve",
    open: async (page, theme) => {
      await page.goto(`${site(theme, "lotus")}/reserve`);
      await expect(page.getByRole("button", { name: "7:00 pm" })).toBeVisible();
    },
  },
  {
    name: "locations",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/locations`);
      await expect(
        page.getByRole("radio", { name: /Riverside/ }),
      ).toBeVisible();
    },
  },
  {
    name: "not-found",
    open: async (page, theme) => {
      await page.goto(`${site(theme)}/no-such-page`);
      await h1(page, "We can’t find that page");
    },
  },
  // The two ends a theme has to hold together at.
  {
    name: "long-names-home",
    open: async (page, theme) => {
      await page.goto(`${site(theme, "long")}/`);
      await h1(page);
    },
  },
  {
    name: "long-names-large-menu",
    open: async (page, theme) => {
      await page.goto(`${site(theme, "long")}/menu`);
      await h1(page, /menu$/);
    },
  },
  {
    name: "long-names-locations",
    open: async (page, theme) => {
      await page.goto(`${site(theme, "long")}/locations`);
      await expect(page.getByRole("radio").first()).toBeVisible();
    },
  },
  {
    name: "no-photos-one-location-home",
    open: async (page, theme) => {
      await page.goto(`${site(theme, "bare")}/`);
      await h1(page);
    },
  },
  {
    name: "no-photos-one-location-menu",
    open: async (page, theme) => {
      await page.goto(`${site(theme, "bare")}/menu`);
      await h1(page, /menu$/);
    },
  },
  {
    name: "no-photos-one-location-contact",
    open: async (page, theme) => {
      await page.goto(`${site(theme, "bare")}/contact`);
      await h1(page, "Get in touch");
    },
  },
  // Every header, home page top and footer, in this theme's colours.
  ...["headers", "tops", "footers"].map((part) => ({
    name: `every-${part}`,
    open: async (page: Page, theme: string) => {
      await page.goto(
        `http://demo.localhost:3100/theme-tokens/${theme}/${part}`,
      );
      await h1(page);
    },
  })),
];

/**
 * What on the page reaches past the right edge of the screen. A part that
 * scrolls sideways by design, such as a row of category chips, is not
 * counted: only what makes the page itself scroll.
 */
async function overflow(page: Page) {
  return page.evaluate(() => {
    const wide = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= wide + 1) return undefined;
    const scrolls = (element: Element | null): boolean => {
      for (
        let one = element;
        one && one !== document.body;
        one = one.parentElement
      ) {
        const style = getComputedStyle(one);
        if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) return true;
        if (style.position === "fixed") return true;
      }
      return false;
    };
    const names: string[] = [];
    for (const element of document.body.querySelectorAll("*")) {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.right <= wide + 1) continue;
      if (scrolls(element.parentElement)) continue;
      const text = (element.textContent ?? "").trim().slice(0, 40);
      names.push(
        `<${element.tagName.toLowerCase()}${element.className && typeof element.className === "string" ? ` class="${element.className.slice(0, 50)}"` : ""}> reaches ${Math.round(box.right)} px${text ? ` ("${text}")` : ""}`,
      );
      if (names.length === 3) break;
    }
    return `the page is ${document.documentElement.scrollWidth} px wide on a ${wide} px screen: ${names.join("; ") || "no single part found"}`;
  });
}

/**
 * A link, button or field that is cut off at the side of the screen, where
 * a guest cannot reach it: pushed out by something too wide beside it.
 */
async function cutOff(page: Page) {
  return page.evaluate(() => {
    const wide = document.documentElement.clientWidth;
    const sideways = (element: Element | null): boolean => {
      for (
        let one = element;
        one && one !== document.body;
        one = one.parentElement
      )
        if (/(auto|scroll)/.test(getComputedStyle(one).overflowX)) return true;
      return false;
    };
    // The card or sheet the control stands in: the nearest box with a border.
    const card = (element: Element) => {
      let one = element.parentElement;
      while (
        one &&
        one !== document.body &&
        (Number.parseFloat(getComputedStyle(one).borderRightWidth) === 0 ||
          one.clientWidth < 200)
      )
        one = one.parentElement;
      return one?.getBoundingClientRect().right ?? wide;
    };
    const names: string[] = [];
    for (const element of document.querySelectorAll<HTMLElement>(
      "a[href], button, input, select, textarea",
    )) {
      const box = element.getBoundingClientRect();
      if (box.width < 8 || box.height < 8) continue;
      if (!element.checkVisibility({ visibilityProperty: true })) continue;
      if (box.right <= Math.min(wide, card(element)) + 1 && box.left >= -1)
        continue;
      // Off the screen on purpose: a closed drawer, or a link for keyboards.
      if (box.left >= wide || box.right <= 0) continue;
      if (sideways(element.parentElement)) continue;
      names.push(
        (element.getAttribute("aria-label") ?? element.textContent ?? "")
          .trim()
          .slice(0, 40) || element.tagName.toLowerCase(),
      );
      if (names.length === 3) break;
    }
    return names.length
      ? `past the side of the screen or of its card: ${names.map((one) => `"${one}"`).join(", ")}`
      : undefined;
  });
}

function keep(theme: string, name: string, findings: Finding[]) {
  const dir = path.join(galleryDir, theme);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    path.join(dir, `${name}.findings.json`),
    JSON.stringify(findings, null, 1),
  );
}

for (const theme of themes) {
  for (const width of widths)
    test(`every page in the ${theme} theme at ${width} px`, async ({
      browser,
    }) => {
      const findings: Finding[] = [];
      const dir = path.join(galleryDir, theme);
      mkdirSync(dir, { recursive: true });
      for (const { name, fullPage = true, open } of pages) {
        // A fresh visitor for each page, as the pages are listed.
        const context = await browser.newContext({
          viewport: { width, height: width < 700 ? 800 : 900 },
          isMobile: width < 700,
          hasTouch: width < 700,
        });
        const page = await context.newPage();
        await page.request.post(`${mock}/test/reset`);
        await page.route("https://photos.test/**", (route) =>
          route.fulfill({ contentType: "image/svg+xml", body: grey }),
        );
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        try {
          await open(page, theme);
          // Measured once the theme's own letters are in: a wide display
          // font is what pushes things off a narrow screen.
          await page.waitForLoadState("networkidle").catch(() => undefined);
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(250);
          const wide = await overflow(page);
          if (wide) findings.push({ theme, page: name, width, what: wide });
          const cut = await cutOff(page);
          if (cut) findings.push({ theme, page: name, width, what: cut });
          for (const error of errors)
            findings.push({
              theme,
              page: name,
              width,
              what: `a script error: ${error}`,
            });
        } catch (error) {
          findings.push({
            theme,
            page: name,
            width,
            what: `the page did not open as expected: ${String(error).split("\n")[0].slice(0, 200)}`,
          });
        }
        await page
          .screenshot({
            path: path.join(dir, `${name}-${width}.jpg`),
            type: "jpeg",
            quality: 60,
            fullPage,
          })
          .catch(() => undefined);
        // After the picture: going through the page moves it and marks it.
        for (const what of await faults(page, partsPages.get(name)))
          findings.push({ theme, page: name, width, what });
        for (const what of (await walk(page)).wrong)
          findings.push({ theme, page: name, width, what });
        await context.close();
      }
      keep(theme, `pages-${width}`, findings);
      expect(findings.map((one) => `${one.page}: ${one.what}`)).toEqual([]);
    });

  test(`the ${theme} theme places an order, pays by card and follows it`, async ({
    page,
  }) => {
    const findings: Finding[] = [];
    const dir = path.join(galleryDir, theme);
    mkdirSync(dir, { recursive: true });
    const shot = (name: string) =>
      page.screenshot({
        path: path.join(dir, `${name}-1280.jpg`),
        type: "jpeg",
        quality: 60,
        fullPage: true,
      });
    try {
      // The Lotus restaurant takes cards. Stripe's script is a stand-in.
      await standInForStripe(page);
      const origin = site(theme, "lotus");
      await addDish(page, origin, dishes[theme] ?? "Pad see ew");
      await page.goto(`${origin}/checkout`);
      await fillGuest(page);
      await expect(
        page.getByRole("radio", { name: "Credit or debit card" }),
      ).toBeChecked();
      await page.getByRole("button", { name: /Continue to payment/ }).click();
      await expect(page.getByRole("status").first()).toHaveText(
        "Order A-200 is ready to pay",
      );
      await shot("card-order-1-pay");
      await page.getByLabel("Card number").fill("ok");
      await page.getByRole("button", { name: /^Pay/ }).click();
      await expect(page).toHaveURL(/\/orders\/lookup\?token=link-200$/, {
        timeout: 15_000,
      });
      const headline = page.getByRole("heading", { level: 1 });
      await expect(headline).toHaveText("Your order is confirmed");
      await shot("card-order-2-paid");
      // The kitchen moves it on, and the page follows by itself.
      for (const [status, words] of [
        ["PREPARING", "Your order is in the kitchen"],
        ["READY_FOR_PICKUP", "Your order is ready"],
        ["PICKED_UP", "Your order was picked up"],
      ]) {
        await page.request.post(`${mock}/test/guest-order`, {
          data: { status },
        });
        await expect(headline).toHaveText(words, { timeout: 20_000 });
      }
      await shot("card-order-3-picked-up");
    } catch (error) {
      findings.push({
        theme,
        page: "card-order-1-pay",
        width: 1280,
        what: `the card order did not go through: ${String(error).split("\n")[0].slice(0, 200)}`,
      });
    }
    keep(theme, "card-order", findings);
    expect(findings.map((one) => one.what)).toEqual([]);
  });
}
