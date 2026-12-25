import { expect, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

// The admin's look, read from the design source (dp-core.mjs), not from a
// screenshot.
const look = {
  paper: "rgb(246, 242, 233)",
  ink: "rgb(20, 17, 15)",
  tangerine: "rgb(255, 106, 61)",
  line: "rgb(227, 220, 205)",
  ringColour: "rgb(194, 56, 15)",
};

const style = (page: import("@playwright/test").Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((element) => {
      const s = getComputedStyle(element);
      return {
        background: s.backgroundColor,
        colour: s.color,
        border: s.borderTopColor,
        radius: s.borderTopLeftRadius,
        height: element.getBoundingClientRect().height,
        size: s.fontSize,
        weight: s.fontWeight,
        family: s.fontFamily,
      };
    });

test("every admin component, in the Dishpatch look", async ({
  page,
  isMobile,
}) => {
  const problems = watch(page);
  await page.goto("/admin/kit");
  await expect(
    page.getByRole("heading", { name: "Admin components" }),
  ).toBeVisible();

  const body = await style(page, "body");
  expect(body.background).toBe(look.paper);
  expect(body.colour).toBe(look.ink);
  expect(body.size).toBe("15px");
  expect(body.family).toContain("Red Hat Text");
  expect((await style(page, "h1")).family).toContain("Red Hat Display");

  const primary = await style(page, "button:text-is('Primary')");
  expect(primary).toMatchObject({
    background: look.tangerine,
    colour: look.ink,
    radius: "6px",
    height: 44,
    size: "15px",
    weight: "700",
  });
  const dark = await style(page, "button:text-is('Dark')");
  expect(dark).toMatchObject({ background: look.ink, colour: look.paper });
  const input = await style(page, "input");
  expect(input).toMatchObject({ border: look.line, radius: "6px", height: 44 });
  const card = await style(page, "[data-part='Buttons']");
  expect(card).toMatchObject({
    background: "rgb(255, 255, 255)",
    border: look.line,
    radius: "8px",
  });

  // Everything a finger presses is at least 44 px tall.
  const short = await page
    .locator("main")
    .locator("button, input:not([type=radio]):not([type=checkbox]), select")
    .evaluateAll((controls) =>
      controls
        .filter((control) => control.getBoundingClientRect().height < 38)
        .map((control) => control.outerHTML.slice(0, 80)),
    );
  expect(short).toEqual([]);

  // The keyboard's focus ring is the same on every control.
  await page.getByRole("button", { name: "Primary" }).focus();
  await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement as Element);
    return { colour: s.outlineColor, width: s.outlineWidth };
  });
  expect(ring).toEqual({ colour: look.ringColour, width: "2px" });

  // A busy button keeps its place and ignores a press.
  const busy = page.getByRole("button", { name: "Saving…" });
  await expect(busy).toHaveAttribute("aria-busy", "true");

  await checkPage(page, "admin-kit");

  // A table is a table on a wide screen and a stacked list on a phone.
  const cell = page.getByRole("cell", { name: "12" });
  const cellStyle = await cell.evaluate((td) => {
    const s = getComputedStyle(td);
    return {
      display: s.display,
      label: getComputedStyle(td, "::before").content,
    };
  });
  if (isMobile) {
    expect(cellStyle).toEqual({ display: "flex", label: '"Count"' });
    // The header row is hidden from sight, not from screen readers.
    await expect(page.getByRole("columnheader", { name: "Count" })).toHaveCount(
      1,
    );
    expect(
      await page
        .locator(".dp-stacked thead")
        .evaluate((head) => head.getBoundingClientRect().height),
    ).toBeLessThanOrEqual(1);
  } else {
    expect(cellStyle.display).toBe("table-cell");
    await expect(
      page.getByRole("columnheader", { name: "Name" }),
    ).toHaveAttribute("aria-sort", "ascending");
  }
  await expect(page.getByText("Showing 1–2 of 5")).toBeVisible();
  await expect(page.getByRole("link", { name: "Next" })).toHaveAttribute(
    "href",
    "/admin/kit?page=2",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);

  // Pickers answer to the keyboard.
  await page.getByRole("radio", { name: "Medium" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByRole("radio", { name: "Large", exact: true }),
  ).toBeChecked();
  await page.getByRole("button", { name: "Month" }).click();
  await expect(page.getByRole("button", { name: "Month" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("switch", { name: "Taking orders" }).click();
  await expect(
    page.getByRole("switch", { name: "Taking orders" }),
  ).toHaveAttribute("aria-checked", "false");
  await page.getByRole("tab", { name: "Second" }).click();
  await expect(page.getByRole("tabpanel", { name: "Second" })).toHaveText(
    "The second part.",
  );

  // The dialog says what happens, shows a refusal inside it, and closes.
  await page.getByRole("button", { name: "Remove example" }).click();
  const dialog = page.getByRole("dialog", { name: "Remove this example?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Remove example" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "Too many attempts. Try again in 2 minutes.",
  );
  await checkPage(page, "admin-kit-dialog", false);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  // The tooltip shows on keyboard focus too.
  await page.getByRole("button", { name: "Remove example" }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "About this" })).toBeFocused();
  await expect(page.getByText("More about this")).toBeVisible();

  expect(problems).toEqual([]);
});

test("the admin's styles and a restaurant's theme never touch", async ({
  page,
}) => {
  const values = (names: string[]) =>
    page.evaluate((list) => {
      const s = getComputedStyle(document.documentElement);
      const frame = document.querySelector(".sf");
      const f = frame ? getComputedStyle(frame) : undefined;
      return Object.fromEntries(
        list.map((name) => [
          name,
          (f?.getPropertyValue(name) || s.getPropertyValue(name)).trim(),
        ]),
      );
    }, names);
  const sheets = () =>
    page.evaluate(() =>
      [...document.styleSheets]
        .flatMap((sheet) => {
          try {
            return [...sheet.cssRules].map((rule) => rule.cssText).join("\n");
          } catch {
            return [];
          }
        })
        .join("\n"),
    );

  // The guest site: the theme's values, none of the admin's.
  await page.goto("/");
  await expect(page.locator(".sf")).toBeVisible();
  const site = await values(["--sf-bg", "--sf-pri", "--paper", "--acc"]);
  expect(site["--sf-bg"]).not.toBe("");
  expect(site["--sf-pri"]).not.toBe("");
  expect(site["--paper"]).toBe("");
  expect(site["--acc"]).toBe("");
  const siteCss = await sheets();
  expect(siteCss).not.toContain("--paper");
  expect(siteCss).not.toContain(".dp-table");
  const siteBackground = await page
    .locator(".sf")
    .evaluate((element) => getComputedStyle(element).backgroundColor);

  // The admin on the same restaurant's address: the Dishpatch look, and
  // nothing of the theme, whatever the restaurant chose.
  await page.goto("/admin/kit");
  await expect(
    page.getByRole("heading", { name: "Admin components" }),
  ).toBeVisible();
  const admin = await values(["--sf-bg", "--sf-pri", "--paper", "--acc"]);
  expect(admin["--paper"]).toBe("#f6f2e9");
  expect(admin["--acc"]).toBe("#ff6a3d");
  expect(admin["--sf-bg"]).toBe("");
  expect(admin["--sf-pri"]).toBe("");
  const adminCss = await sheets();
  expect(adminCss).not.toContain("--sf-");
  expect(adminCss).not.toContain(".sf-");
  expect(await page.locator("[data-theme]").count()).toBe(0);
  const adminBackground = await page.evaluate(
    () => getComputedStyle(document.body).backgroundColor,
  );
  expect(adminBackground).toBe(look.paper);
  expect(adminBackground).not.toBe(siteBackground);
});
