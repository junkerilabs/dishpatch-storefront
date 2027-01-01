import { expect, test } from "@playwright/test";
import { besideBoard, hasBoard } from "./boards";
import { checkPage, watch } from "./check-page";

test("a restaurant's site opens in its published theme and brand colour", async ({
  page,
}) => {
  const problems = watch(page);
  const response = await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Folded by hand, every morning",
  );
  const frame = page.locator(".sf");
  await expect(frame).toHaveAttribute("data-theme", "HIMAL");
  await expect(frame).toHaveCSS("background-color", "rgb(255, 248, 236)");
  await expect(frame).toHaveCSS("font-family", /^"?Mukta/);
  // The restaurant's own colour, #c2380f, in the main-colour role.
  expect(
    await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--sf-pri"),
    ),
  ).toBe("#C2380F");
  // The theme is in the first bytes of the page, not added by a script.
  expect(await response?.text()).toContain("--sf-bg:#FFF8EC");
  await checkPage(page, "home-himal");
  expect(problems).toEqual([]);
});

test("the home page shows dishes from the live menu, and the offer", async ({
  page,
}) => {
  await page.goto("/");
  const featured = page.locator("#featured");
  await expect(
    featured.getByRole("heading", { level: 2, name: "Most ordered" }),
  ).toBeVisible();
  // Two of the three picks are on the menu. One of those is sold out.
  const dishes = featured.getByRole("listitem");
  await expect(dishes).toHaveCount(2);
  await expect(dishes.nth(0)).toContainText("Chicken momo");
  await expect(dishes.nth(0)).toContainText("$12.50");
  await expect(
    dishes.nth(0).getByRole("link", { name: "Add Chicken momo" }),
  ).toHaveAttribute("href", /^\/menu\?item=/);
  await expect(dishes.nth(1)).toContainText("Sold out");
  await expect(dishes.nth(1).getByRole("link")).toHaveCount(0);

  await expect(page.getByText("MOMO10", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Add to my order" }),
  ).toHaveAttribute("href", "/menu?coupon=MOMO10");
  await expect(page.getByText("Steamed to order. Open late.")).toBeAttached();
});

test("the home page shows real reviews, newest first, and the owner's answers", async ({
  page,
}) => {
  await page.goto("/");
  const reviews = page.getByRole("figure");
  await expect(reviews).toHaveCount(2);
  await expect(reviews.nth(0)).toContainText("Quick pickup, hot food.");
  await expect(reviews.nth(0)).toContainText("Sam · on Yelp, December 2026");
  await expect(reviews.nth(1)).toContainText("Pema · on Google, October 2026");
  await expect(page.getByText("Pickup only for now.")).toBeVisible();
  // This restaurant's rewards program is off, so the section is not there.
  await expect(page.locator("#rewards")).toHaveCount(0);
});

test("rewards show the restaurant's own rates, and locations their hours", async ({
  page,
}) => {
  await page.goto("http://lotus.localhost:3100/");
  const rewards = page.locator("#rewards");
  await expect(rewards).toContainText("Earn 2 points for every $1 you spend.");
  await expect(rewards).toContainText("200 points take $10.00 off an order.");
  const locations = page.locator("#locations");
  await expect(locations.getByRole("heading", { level: 3 })).toHaveText(
    "Downtown",
  );
  await expect(locations).toContainText("Saturday and Sunday");
  await expect(locations).toContainText("10 am – 9:30 pm");
});

test("a design from a newer backend still opens, on safe defaults", async ({
  page,
}) => {
  const problems = watch(page);
  // Lotus has a header and a section this version does not know.
  await page.goto("http://lotus.localhost:3100/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Thai cooking, made to order",
  );
  const frame = page.locator(".sf");
  await expect(frame).toHaveAttribute("data-theme", "TABLE");
  await expect(frame).toHaveCSS("background-color", "rgb(27, 17, 20)");
  await checkPage(page, "home-table");
  expect(problems).toEqual([]);
});

test("a preview link shows the draft, privately", async ({ page }) => {
  const problems = watch(page);
  const response = await page.goto("/preview/preview-token-that-still-works");
  await expect(page.getByRole("status")).toHaveText(
    "Preview. Guests do not see this until it is published.",
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "A new heading, not live yet",
  );
  await expect(
    page.getByRole("heading", { name: "A story still being written" }),
  ).toBeVisible();
  // The draft's look, which is not the live one.
  await expect(page.locator(".sf")).toHaveAttribute("data-theme", "CORNER");

  const headers = response?.headers() ?? {};
  expect(headers["cache-control"]).toContain("no-store");
  expect(headers["cache-control"]).not.toContain("public");
  expect(headers["x-robots-tag"]).toContain("noindex");
  expect(headers["referrer-policy"]).toBe("no-referrer");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
  await checkPage(page, "preview");
  expect(problems).toEqual([]);

  // The live site still shows the published design.
  await page.goto("/");
  await expect(page.locator(".sf")).toHaveAttribute("data-theme", "HIMAL");
});

test("a preview link that has run out says so", async ({ page }) => {
  for (const token of ["a-preview-token-that-ran-out", "x"]) {
    const response = await page.goto(`/preview/${token}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "This preview has ended",
    );
    expect(response?.headers()["cache-control"]).toContain("no-store");
  }
  await checkPage(page, "preview-ended");
});

test("one restaurant's preview link does not open on another's site", async ({
  page,
}) => {
  await page.goto(
    "http://lotus.localhost:3100/preview/preview-token-that-still-works",
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "This preview has ended",
  );
});

test("the Table theme lays the over-photo header on the top photo", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  // A photo that is almost white, the hardest one to read a header on.
  await page.route("https://photos.test/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 12"><rect width="16" height="12" fill="#F6F1E7"/><circle cx="11" cy="6" r="3" fill="#FFF"/></svg>',
    }),
  );
  await page.goto("http://pasta.localhost:3100/");
  await expect(page.locator(".sf")).toHaveAttribute("data-theme", "TABLE");
  const header = page.locator("header");
  const photo = page.locator("main section").first().locator("img");
  await expect(photo).toHaveAttribute("src", /light\.svg$/);
  // The header starts where the photo starts and lies wholly on it.
  await expect(async () => {
    const bar = await header.boundingBox();
    const picture = await photo.boundingBox();
    if (!bar || !picture) throw new Error("Not drawn yet.");
    expect(Math.abs(bar.y - picture.y)).toBeLessThanOrEqual(1);
    expect(bar.y + bar.height).toBeLessThan(picture.y + picture.height);
    expect(picture.width).toBeGreaterThanOrEqual(bar.width);
  }).toPass();
  // White text, with a dark fade behind it that a light photo cannot wash out.
  await expect(header).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(header).toHaveCSS("background-image", /linear-gradient/);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Dinner worth dressing up for",
    }),
  ).toBeVisible();
  await checkPage(page, "home-table-over-photo");
  if (hasBoard("ThemeTable"))
    await besideBoard(browser, page, "ThemeTable", "table-over-photo");
  expect(problems).toEqual([]);

  // Another page of the same site has no photo: the classic header.
  await page.goto("http://pasta.localhost:3100/contact");
  await expect(page.locator("header")).not.toHaveCSS(
    "color",
    "rgb(255, 255, 255)",
  );
});

test("with no top photo yet, the over-photo header is a readable bar", async ({
  page,
}) => {
  await page.goto("http://pastabare.localhost:3100/");
  const header = page.locator("header");
  // The page arrives in parts: wait for the one the guest reads first.
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Dinner worth dressing up for",
    }),
  ).toBeVisible();
  await expect(page.locator("main img")).toHaveCount(0);
  // The Table theme's own ink on its own page colour.
  await expect(header).toHaveCSS("color", "rgb(239, 231, 218)");
  await expect(header).toHaveCSS("background-image", "none");
  await checkPage(page, "home-table-no-photo");
});

test("each restaurant's site tells search engines about itself alone", async ({
  page,
  request,
}) => {
  for (const [host, name, other] of [
    ["demo", "Namche Kitchen", "Lotus Thai"],
    ["lotus", "Lotus Thai", "Namche Kitchen"],
  ]) {
    const origin = `http://${host}.localhost:3100`;
    await page.goto(`${origin}/menu?item=none`);
    await expect(page).toHaveTitle(`Menu · ${name}`);
    // One main address for the page, without what was asked of it.
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      `${origin}/menu`,
    );
    const menu = JSON.parse(
      (await page
        .locator('script[type="application/ld+json"]')
        .first()
        .textContent()) ?? "",
    );
    expect(menu["@type"]).toBe("Menu");
    expect(menu.hasMenuSection[0].hasMenuItem[0].offers.priceCurrency).toBe(
      "USD",
    );

    await page.goto(`${origin}/`);
    await expect(page).toHaveTitle(new RegExp(`^${name}.* · Order online$`));
    // A browser gets these as they arrive; a search engine gets them in the head.
    await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute(
      "content",
      name,
    );
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      new RegExp(`^Order online from ${name}`),
    );
    const told = await page
      .locator("title, meta[name], meta[property], link[rel=canonical]")
      .evaluateAll((all) => all.map((one) => one.outerHTML).join(""));
    expect(told.includes(other)).toBe(false);
    expect(/dishpatch|coneeko|heyord/i.test(told)).toBe(false);
    const data = await page
      .locator('script[type="application/ld+json"]')
      .first()
      .textContent();
    const [place] = JSON.parse(data ?? "")["@graph"];
    expect(place["@type"]).toBe("Restaurant");
    expect(place.name).toContain(name);
    expect(place.hasMenu).toBe(`${origin}/menu`);
    expect(place.openingHoursSpecification.length).toBeGreaterThan(0);
    // Ratings are left out: the reviews are copied in from other sites.
    expect(data).not.toMatch(/rating/i);

    // The sitemap lists this restaurant's public pages, at its own address.
    const sitemap = await (await request.get(`${origin}/sitemap.xml`)).text();
    const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
      (found) => found[1],
    );
    expect(listed).toContain(`${origin}/`);
    expect(listed).toContain(`${origin}/menu`);
    expect(listed).toContain(`${origin}/contact`);
    expect(listed.every((address) => address.startsWith(origin))).toBe(true);
    for (const hidden of ["account", "checkout", "orders", "admin", "cart"])
      expect(listed.some((address) => address.includes(`/${hidden}`))).toBe(
        false,
      );
  }
});

test("account, checkout, order and admin pages are kept out of search", async ({
  page,
  request,
}) => {
  for (const path of [
    "/account",
    "/account/orders",
    "/checkout",
    "/cart",
    "/orders/lookup",
    "/sign-in",
    "/register",
    "/admin",
  ]) {
    await page.goto(path);
    await expect(
      page.locator('meta[name="robots"]').first(),
      path,
    ).toHaveAttribute("content", /noindex/);
    // An account page goes on to sign in. Safari's engine lets that win over
    // the next address, unless it has ended.
    await page.waitForLoadState("networkidle");
  }
  // Off production, the robots file closes the whole site.
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toMatch(/Disallow: \/\s*$/);
  // No restaurant, no robots file or sitemap.
  expect(
    (await request.get("http://nobody.localhost:3100/sitemap.xml")).status(),
  ).toBe(404);
});

test("an operator's HTML block shows among the home page's sections, in the theme", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("http://lotus.localhost:3100/");
  const block = page.locator("[data-html-block]");
  // The second section names a block the design does not hold, so one shows.
  await expect(block).toHaveCount(1);
  const heading = block.getByRole("heading", {
    level: 2,
    name: "Join our supper club",
  });
  await expect(heading).toBeVisible();
  // It takes the theme's heading font, like the site's own sections.
  const fontOf = (name: string) =>
    page
      .getByRole("heading", { level: 2, name })
      .evaluate((node) => getComputedStyle(node).fontFamily);
  expect(await fontOf("Join our supper club")).toBe(
    await fontOf("Three generations"),
  );
  await expect(
    block.getByRole("link", { name: "once a month" }),
  ).toHaveAttribute("href", "/contact");
  await checkPage(page, "home-html-block");
  expect(problems).toEqual([]);
});
