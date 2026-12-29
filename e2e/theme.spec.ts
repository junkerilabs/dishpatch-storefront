import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

// What each theme must put on the page, read from the design source.
const themes = [
  {
    name: "himal",
    background: "rgb(255, 248, 236)",
    main: "rgb(179, 38, 30)",
    display: "Yatra One",
    body: "Mukta",
    buttonRadius: "12px",
    fonts: ["yatra-one", "mukta"],
  },
  {
    name: "corner",
    background: "rgb(255, 251, 242)",
    main: "rgb(200, 32, 28)",
    display: "Alfa Slab One",
    body: "Libre Franklin Variable",
    buttonRadius: "8px",
    fonts: ["alfa-slab-one", "libre-franklin"],
  },
  {
    name: "table",
    background: "rgb(27, 17, 20)",
    main: "rgb(200, 164, 98)",
    display: "Newsreader Variable",
    body: "Albert Sans Variable",
    buttonRadius: "0px",
    fonts: ["newsreader", "albert-sans"],
  },
  {
    name: "marquee",
    background: "rgb(246, 245, 240)",
    main: "rgb(217, 43, 20)",
    display: "Anton",
    body: "Schibsted Grotesk Variable",
    buttonRadius: "8px",
    fonts: ["anton", "schibsted-grotesk"],
  },
  {
    name: "stack",
    background: "rgb(18, 17, 16)",
    main: "rgb(255, 90, 31)",
    display: "Archivo Variable",
    body: "Archivo Variable",
    buttonRadius: "12px",
    fonts: ["archivo"],
  },
  {
    name: "smoke",
    background: "rgb(22, 17, 13)",
    main: "rgb(224, 97, 31)",
    display: "Holtwood One SC",
    body: "Work Sans Variable",
    buttonRadius: "4px",
    fonts: ["holtwood-one-sc", "work-sans"],
  },
  {
    name: "forno",
    background: "rgb(251, 241, 223)",
    main: "rgb(201, 47, 27)",
    display: "Fraunces Variable",
    body: "Figtree Variable",
    buttonRadius: "999px",
    fonts: ["fraunces", "figtree"],
  },
  {
    name: "comal",
    background: "rgb(255, 244, 220)",
    main: "rgb(216, 27, 96)",
    display: "Bowlby One",
    body: "Karla Variable",
    buttonRadius: "999px",
    fonts: ["bowlby-one", "karla"],
  },
  {
    name: "saigon",
    background: "rgb(248, 245, 234)",
    main: "rgb(210, 56, 43)",
    display: "Bricolage Grotesque Variable",
    body: "Be Vietnam Pro",
    buttonRadius: "999px",
    fonts: ["bricolage-grotesque", "be-vietnam-pro"],
  },
  {
    name: "kaito",
    background: "rgb(244, 241, 234)",
    main: "rgb(200, 55, 31)",
    display: "Shippori Mincho",
    body: "Zen Kaku Gothic New",
    buttonRadius: "2px",
    fonts: ["shippori-mincho", "zen-kaku-gothic-new"],
  },
  {
    name: "tamarind",
    background: "rgb(14, 42, 43)",
    main: "rgb(242, 160, 29)",
    display: "Rozha One",
    body: "Hind",
    buttonRadius: "10px",
    fonts: ["rozha-one", "hind"],
  },
  {
    name: "lantern",
    background: "rgb(253, 244, 231)",
    main: "rgb(193, 18, 31)",
    display: "DM Serif Display",
    body: "Figtree Variable",
    buttonRadius: "8px",
    fonts: ["dm-serif-display", "figtree"],
  },
  {
    name: "pantry",
    background: "rgb(241, 244, 239)",
    main: "rgb(31, 122, 79)",
    display: "Gabarito Variable",
    body: "Onest Variable",
    buttonRadius: "14px",
    fonts: ["gabarito", "onest"],
  },
  {
    name: "bakehouse",
    background: "rgb(251, 243, 231)",
    main: "rgb(168, 72, 31)",
    display: "Young Serif",
    body: "Instrument Sans Variable",
    buttonRadius: "999px",
    fonts: ["young-serif", "instrument-sans"],
  },
  {
    name: "sprout",
    background: "rgb(243, 247, 236)",
    main: "rgb(19, 75, 51)",
    display: "Bricolage Grotesque Variable",
    body: "Hanken Grotesk Variable",
    buttonRadius: "999px",
    fonts: ["bricolage-grotesque", "hanken-grotesk"],
  },
  {
    name: "detour",
    background: "rgb(255, 225, 77)",
    main: "rgb(179, 25, 15)",
    display: "Bungee",
    body: "DM Sans Variable",
    buttonRadius: "6px",
    fonts: ["bungee", "dm-sans"],
  },
  {
    name: "olea",
    background: "rgb(251, 247, 239)",
    main: "rgb(23, 71, 199)",
    display: "Gloock",
    body: "Hanken Grotesk Variable",
    buttonRadius: "999px",
    fonts: ["gloock", "hanken-grotesk"],
  },
  {
    name: "tiffin",
    background: "rgb(255, 248, 234)",
    main: "rgb(179, 52, 27)",
    display: "Anek Latin Variable",
    body: "Instrument Sans Variable",
    buttonRadius: "14px",
    fonts: ["anek-latin", "instrument-sans"],
  },
  {
    name: "dum",
    background: "rgb(18, 20, 58)",
    main: "rgb(242, 167, 43)",
    display: "Eczar Variable",
    body: "Karla Variable",
    buttonRadius: "8px",
    fonts: ["eczar", "karla"],
  },
  {
    name: "chowk",
    background: "rgb(255, 252, 247)",
    main: "rgb(14, 122, 6)",
    display: "Baloo 2 Variable",
    body: "Albert Sans Variable",
    buttonRadius: "999px",
    fonts: ["baloo-2", "albert-sans"],
  },
];

for (const theme of themes)
  test(`the ${theme.name} theme sets every token, and loads only its own fonts`, async ({
    page,
  }) => {
    const problems = watch(page);
    const fontFiles: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "font") fontFiles.push(request.url());
    });

    await page.goto(`/theme-tokens/${theme.name}`);
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toContainText("every value");
    await page.evaluate(() => document.fonts.ready);

    const frame = page.locator(".sf");
    await expect(frame).toHaveCSS("background-color", theme.background);
    await expect(frame).toHaveCSS(
      "font-family",
      new RegExp(`^"?${theme.body}`),
    );
    await expect(heading).toHaveCSS(
      "font-family",
      new RegExp(`^"?${theme.display}`),
    );
    const button = page.getByRole("button", { name: "Main button" });
    await expect(button).toHaveCSS("background-color", theme.main);
    await expect(button).toHaveCSS("border-radius", theme.buttonRadius);
    // The shared form parts take the theme's colour too.
    await expect(
      page.getByRole("button", { name: "A shared button" }),
    ).toHaveCSS("background-color", theme.main);

    // Both fonts really arrived, and no other theme's did.
    expect(
      await page.evaluate(
        ([display, body]) =>
          document.fonts.check(`16px "${display}"`) &&
          document.fonts.check(`16px "${body}"`),
        [theme.display, theme.body],
      ),
    ).toBe(true);
    expect(fontFiles.length).toBeGreaterThan(0);
    for (const url of fontFiles)
      expect(theme.fonts.some((font) => url.includes(font))).toBe(true);

    await checkPage(page, `tokens-${theme.name}`);
    expect(problems).toEqual([]);
  });

test("a theme this version does not have is not found", async ({ page }) => {
  const response = await page.goto("/theme-tokens/nope");
  expect(response?.status()).toBe(404);
});

const manyHeaders = [
  "landmark-unique",
  "landmark-no-duplicate-banner",
  "landmark-banner-is-top-level",
];

for (const theme of themes)
  test(`all six headers in the ${theme.name} theme`, async ({ page }) => {
    const problems = watch(page);
    await page.goto(`/theme-tokens/${theme.name}/headers`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Headers in",
    );
    await page.evaluate(() => document.fonts.ready);
    const phone = (page.viewportSize()?.width ?? 0) <= 700;
    const classic = page.getByTestId("CLASSIC");

    // The Order button is the home page's, where the header is on the
    // photo: an inner page's header has none, and a phone's never has one.
    await expect(
      classic.getByRole("link", { name: "Order online" }),
    ).toHaveCount(0);
    await expect(
      page
        .getByTestId("CLASSIC-photo")
        .getByRole("link", { name: "Order online" }),
    ).toBeVisible({ visible: !phone });
    await expect(
      classic.getByRole("button", { name: "Open navigation" }),
    ).toBeVisible({ visible: phone });
    await expect(classic.getByRole("navigation", { name: "Main" })).toBeVisible(
      { visible: !phone },
    );
    // Minimal keeps its links behind the menu button at every width.
    await expect(
      page
        .getByTestId("MINIMAL")
        .getByRole("button", { name: "Open navigation" }),
    ).toBeVisible();

    // A real page has one header. This page shows twelve side by side.
    await checkPage(page, `headers-${theme.name}`, true, manyHeaders);

    // The menu opens and closes from the keyboard, and focus comes back.
    const button = page
      .getByTestId("MINIMAL")
      .getByRole("button", { name: "Open navigation" });
    await button.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("dialog", { name: "Sample Kitchen" });
    await expect(menu.getByRole("link", { name: "Our story" })).toBeVisible();
    // The sheet fades in. Scan it once it is fully there.
    await expect(menu).toHaveCSS("opacity", "1");
    await expect(menu).not.toHaveAttribute("data-starting-style");
    await checkPage(page, `phone-menu-${theme.name}`, false, manyHeaders);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();
    expect(problems).toEqual([]);
  });

/**
 * The header's texts, links and buttons that something else is drawn over, or
 * that reach past the screen, and how many were looked at.
 */
const covered = (page: Page) =>
  page.evaluate(() => {
    const wide = document.documentElement.clientWidth;
    const names: string[] = [];
    let seen = 0;
    for (const part of document.querySelectorAll<HTMLElement>(
      "[data-header] :is(a[href], button, .sf-open)",
    )) {
      const box = part.getBoundingClientRect();
      if (!part.checkVisibility({ visibilityProperty: true })) continue;
      if (box.width === 0 || box.height === 0) continue;
      seen++;
      const top = document.elementFromPoint(
        box.x + box.width / 2,
        box.y + box.height / 2,
      );
      if (part.contains(top) && box.left >= 0 && box.right <= wide + 1)
        continue;
      names.push(
        (part.getAttribute("aria-label") ?? part.textContent ?? "").trim(),
      );
    }
    return { seen, names };
  });

for (const theme of themes)
  test(`nothing covers the home page's header in the ${theme.name} theme`, async ({
    page,
    request,
  }, { project }) => {
    // The test sets each width itself, so one project is enough.
    test.skip(project.name !== "desktop");
    // No pop-up left by an earlier test: one lies over the whole page.
    await request.post("http://localhost:4010/test/reset");
    const problems = watch(page);
    await page.route("https://photos.test/**", (route) =>
      route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 12"><rect width="16" height="12" fill="#b9b2a6"/></svg>',
      }),
    );
    // With the theme's own header, and with the Info strip, which an operator
    // can pick in any theme.
    for (const restaurant of ["demo", "strip"]) {
      await page.goto(`http://${theme.name}-${restaurant}.localhost:3100/`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      for (const width of [360, 390, 768, 1280, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(async () => {
          const { seen, names } = await covered(page);
          expect(names, `in ${restaurant} at ${width} px`).toEqual([]);
          // The logo, the cart and the menu button or links, at the least.
          expect(seen).toBeGreaterThanOrEqual(3);
        }).toPass({ timeout: 5_000 });
      }
    }

    // The strip is a bar in the theme's ink, above the header, as on the
    // boards that have one. A wide screen has the address too.
    const strip = page.getByRole("region", { name: "Hours and contact" });
    await expect(strip.locator(".sf-open")).toBeVisible();
    // Under the headline it would say so a second time.
    await expect(
      page.locator("section:has(h1) .sf-open:not([data-header] *)"),
    ).toHaveCount(0);
    await expect(strip.getByRole("link", { name: /Alder/ })).toBeVisible();
    const ink = await page
      .getByRole("heading", { level: 2 })
      .first()
      .evaluate((heading) => {
        const probe = document.createElement("i");
        probe.style.color = "var(--sf-ink)";
        heading.append(probe);
        const { color } = getComputedStyle(probe);
        probe.remove();
        return color;
      });
    await expect(strip).toHaveCSS("background-color", ink);
    const bar = await strip.boundingBox();
    const header = await page.locator("header").boundingBox();
    expect((bar?.y ?? 0) + (bar?.height ?? 0)).toBeLessThanOrEqual(
      (header?.y ?? 0) + 1,
    );

    // This check sees the fault it is here for: where the photo lies under
    // the header, a strip with no position of its own is behind the photo.
    const onPhoto = await page
      .locator("header")
      .evaluate((element) => getComputedStyle(element).position === "relative");
    await strip.evaluate((element) => {
      element.style.position = "static";
    });
    expect((await covered(page)).names.length > 0).toBe(onPhoto);
    expect(problems).toEqual([]);
  });

for (const theme of themes)
  test(`the three home page tops in the ${theme.name} theme`, async ({
    page,
  }) => {
    const problems = watch(page);
    const videos: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith(".mp4")) videos.push(request.url());
    });
    // A guest who asked for less motion: nothing moves and no video loads.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/theme-tokens/${theme.name}/tops`);
    await page.evaluate(() => document.fonts.ready);

    const still = page.getByTestId("STILL_PHOTO");
    await expect(still.getByRole("heading", { level: 1 })).toHaveText(
      "Cooked to order, every day",
    );
    await expect(
      still.getByRole("link", { name: "Order pickup" }),
    ).toBeVisible();
    await expect(still.getByText("Open now · until 10 pm")).toBeVisible();
    // The main picture is asked for first.
    await expect(still.locator("img").first()).toHaveAttribute(
      "fetchpriority",
      "high",
    );

    const changing = page.getByTestId("CHANGING_PHOTOS");
    await expect(
      changing.getByRole("button", { name: "Play photos" }),
    ).toBeDisabled();
    await changing.getByRole("button", { name: "Next photo" }).click();
    await expect(changing.getByText(/^Photo 2 of/)).toBeAttached();

    await expect(
      page
        .getByTestId("SILENT_VIDEO")
        .getByRole("button", { name: "Play video" }),
    ).toBeVisible();
    expect(videos).toEqual([]);

    // No photo yet: the top is still whole.
    const bare = page.getByTestId("NO_PHOTO");
    await expect(bare.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(bare.locator("img")).toHaveCount(0);

    await checkPage(page, `tops-${theme.name}`, true, manyHeaders);
    expect(problems).toEqual([]);
  });

for (const theme of themes)
  test(`the four footers in the ${theme.name} theme`, async ({ page }) => {
    const problems = watch(page);
    await page.goto(`/theme-tokens/${theme.name}/footers`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Footers in",
    );
    await page.evaluate(() => document.fonts.ready);

    for (const option of ["SIMPLE", "COLUMNS", "BIG_NAME", "ORDER_BUTTON"]) {
      // Inside a section a footer is not the page's footer, so find it by tag.
      const footer = page.getByTestId(option).locator("footer");
      await expect(footer).toContainText("Powered by Coneeko");
      await expect(footer.locator('a[href^="tel:"]')).toBeVisible();
      await expect(footer.getByRole("link", { name: "Privacy" })).toBeVisible();
    }
    // The restaurant's name fills the width without pushing the page sideways.
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);

    // And none of its letters is cut off, however wide the theme's letters.
    expect(
      await page
        .locator('[data-footer="big-name"] .sf-h')
        .evaluate((name) => name.scrollWidth <= name.clientWidth),
    ).toBe(true);

    // A real page has one footer. This page shows four.
    await checkPage(page, `footers-${theme.name}`, true, [
      ...manyHeaders,
      "landmark-no-duplicate-contentinfo",
      "landmark-contentinfo-is-top-level",
    ]);
    expect(problems).toEqual([]);
  });

for (const theme of themes)
  test(`the menu and offer sections in the ${theme.name} theme`, async ({
    page,
  }) => {
    const problems = watch(page);
    await page.goto(`/theme-tokens/${theme.name}/menu-sections`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Menu sections in",
    );
    await page.evaluate(() => document.fonts.ready);

    const featured = page.locator("#featured");
    await expect(featured.getByRole("listitem")).toHaveCount(4);
    await expect(featured.getByText("Sold out")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Add to my order" }),
    ).toHaveAttribute("href", "/menu?coupon=SAMPLE10");

    // The strip moves until the guest pauses it.
    const track = page.locator(".sf-strip-track");
    await expect(track).toHaveCSS("animation-name", "sf-strip");
    await expect(track).toHaveCSS("animation-play-state", "running");
    await page.getByRole("button", { name: "Pause the moving text" }).click();
    await expect(track).toHaveCSS("animation-play-state", "paused");
    // Nothing pushes the page sideways.
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);

    await checkPage(page, `menu-sections-${theme.name}`, true);
    expect(problems).toEqual([]);
  });

test("the moving strip stays still for a guest who prefers less motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/theme-tokens/himal/menu-sections");
  await expect(page.locator(".sf-strip-track")).toHaveCSS(
    "animation-name",
    "none",
  );
  await expect(
    page.getByRole("button", { name: "Pause the moving text" }),
  ).toBeHidden();
});

for (const theme of themes)
  test(`the story, review and information sections in the ${theme.name} theme`, async ({
    page,
  }) => {
    const problems = watch(page);
    await page.goto(`/theme-tokens/${theme.name}/info-sections`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Information sections in",
    );
    await page.evaluate(() => document.fonts.ready);

    await expect(page.getByRole("figure")).toHaveCount(3);
    await expect(page.locator("#locations").getByRole("listitem")).toHaveCount(
      2,
    );
    // A closed answer opens from the keyboard.
    const second = page.getByText("A second sample question?");
    await expect(page.getByText("A second answer.")).toBeHidden();
    await second.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("A second answer.")).toBeVisible();
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);

    await checkPage(page, `info-sections-${theme.name}`, true);
    expect(problems).toEqual([]);
  });
