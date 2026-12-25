import { expect, test } from "@playwright/test";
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

    // On a phone the header has the menu button and no Order button.
    await expect(
      classic.getByRole("link", { name: "Order online" }),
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
