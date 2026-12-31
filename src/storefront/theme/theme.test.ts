import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  contrast,
  contrastFailures,
  mainColourAsText,
  minimumContrast,
  shownContrastFailures,
  withBrandColour,
} from "./contrast";
import { themeCss, themeVariables } from "./css";
import { isThemeName, loadTheme, themeNames } from "./index";
import { type ThemeInput, themeSchema } from "./schema";

const himalInput = (await import("./data/himal")).himal;

describe("the theme shape", () => {
  it.each(themeNames)("%s is a valid theme", async (name) => {
    const theme = await loadTheme(name);
    expect(theme.id).toBe(name.toLowerCase());
  });

  it("fills in what a theme leaves out", async () => {
    const himal = await loadTheme("HIMAL");
    expect(himal.radius.hero).toBe("0px");
    expect(himal.radius.spotlight).toBe("var(--sf-r)");
    expect(himal.button).toEqual({
      transform: "none",
      tracking: "normal",
      skew: "none",
    });
    expect(himal.layout.heroAspect).toBe("1 / 1");
  });

  it("refuses a colour that is not a hex value", () => {
    const bad: ThemeInput = {
      ...himalInput,
      light: { ...himalInput.light, pri: "red" },
    };
    expect(themeSchema.safeParse(bad).success).toBe(false);
  });

  it("refuses a role it does not know, so a typing mistake cannot ship", () => {
    const bad = {
      ...himalInput,
      light: { ...himalInput.light, primry: "#000000" },
    };
    expect(themeSchema.safeParse(bad).success).toBe(false);
  });

  it("carries no copy, dishes or photos from the mock-ups", async () => {
    for (const name of themeNames) {
      const text = JSON.stringify(await loadTheme(name));
      expect(text).not.toMatch(
        /Namche|Tony|Maison|momo|\$\d|photo|\.jpg|\.png|https?:/i,
      );
    }
  });

  it("knows a theme name from a string that is not one", () => {
    expect(isThemeName("HIMAL")).toBe(true);
    expect(isThemeName("himal")).toBe(false);
    expect(isThemeName("constructor")).toBe(false);
    expect(isThemeName(undefined)).toBe(false);
  });
});

describe("the values a theme puts on the page", () => {
  it("match the design source for Himal", async () => {
    const { variables } = themeVariables(await loadTheme("HIMAL"));
    expect(variables).toMatchObject({
      "color-scheme": "light",
      "--sf-bg": "#FFF8EC",
      "--sf-pri": "#B3261E",
      "--sf-on": "#FFFFFF",
      "--sf-acc": "#F2B01E",
      "--sf-line": "#2A141024",
      "--sf-em": "var(--sf-acc)",
      "--sf-font-display": "'Yatra One', serif",
      "--sf-font-body": "Mukta, sans-serif",
      "--sf-h1": "clamp(44px,7cqi,100px)",
      "--sf-h2": "clamp(30px,4.200cqi,56px)",
      "--sf-logo": "30px",
      "--sf-r": "20px",
      "--sf-rb": "12px",
      "--sf-rc": "20px",
      "--sf-plus-r": "50%",
      "--sf-band-top-h": "14px",
      "--sf-band-bottom-h": "0px",
    });
  });

  it("use the dark palette for a theme that is dark", async () => {
    const { variables } = themeVariables(await loadTheme("TABLE"));
    expect(variables).toMatchObject({
      "color-scheme": "dark",
      "--sf-bg": "#1B1114",
      "--sf-pri": "#C8A462",
      "--sf-r": "0px",
      "--sf-rh": "0px",
      "--sf-em": "var(--sf-pri)",
    });
  });

  it("carry Corner's patterned bands, built from its own colours", async () => {
    const { variables } = themeVariables(await loadTheme("CORNER"));
    expect(variables["--sf-band-top"]).toBe(
      "repeating-linear-gradient(90deg,var(--sf-pri) 0 28px,var(--sf-card) 28px 56px)",
    );
    expect(variables["--sf-band-bottom-h"]).toBe("16px");
  });

  it("carry Chowk's drawn patterns, each a file the site serves", async () => {
    const { variables } = themeVariables(await loadTheme("CHOWK"));
    const files = Object.values(variables).flatMap((value) =>
      [...value.matchAll(/url\(([^)]+)\)/g)].map(([, file]) => file),
    );
    expect(new Set(files).size).toBe(6);
    for (const file of files)
      expect(existsSync(`public${file}`), file).toBe(true);
    // A theme without patterns keeps the plain colours and the plain strip.
    expect(themeVariables(await loadTheme("OLEA")).variables).toMatchObject({
      "--sf-art-hero": "none",
      "--sf-art-band": "none",
      "--sf-art-offer": "none",
      "--sf-strip-top-h": "0px",
      "--sf-strip-pad": "14px 0",
      "--sf-strip-bottom-h": "0px",
    });
  });

  it("set the same names in every theme, so no component depends on one", async () => {
    const names = await Promise.all(
      themeNames.map(async (name) =>
        Object.keys(themeVariables(await loadTheme(name)).variables),
      ),
    );
    for (const list of names) expect(list).toEqual(names[0]);
  });

  it("are written as one rule on the root", () => {
    expect(themeCss({ "--sf-bg": "#FFFFFF", "--sf-r": "4px" })).toBe(
      ":root{--sf-bg:#FFFFFF;--sf-r:4px}",
    );
  });
});

describe("the contrast rule", () => {
  it("measures contrast as WCAG does", () => {
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrast("#FFFFFF", "#FFFFFF")).toBe(1);
    expect(contrast("#767676", "#FFFFFF")).toBeCloseTo(4.54, 2);
  });

  it.each(themeNames)(
    "%s is readable in the palette guests see",
    async (name) => {
      const theme = await loadTheme(name);
      expect(shownContrastFailures(theme[theme.mode])).toEqual([]);
    },
  );

  it.each(themeNames)(
    "%s has an error colour that is readable on every background",
    async (name) => {
      const theme = await loadTheme(name);
      const { bg, alt, card } = theme[theme.mode];
      const error = themeVariables(theme).variables["--sf-error"];
      for (const surface of [bg, alt, card])
        expect(contrast(error, surface)).toBeGreaterThanOrEqual(
          minimumContrast,
        );
    },
  );

  it("keeps a faint main colour on buttons and darkens it only as text", async () => {
    const marquee = await loadTheme("MARQUEE");
    const palette = marquee[marquee.mode];
    // As the design source has it, the main colour is too faint as text.
    expect(contrastFailures(palette).map((f) => f.name)).toEqual([
      "main colour as text on the page",
      "main colour as text on a band",
    ]);
    const text = mainColourAsText(palette);
    expect(text).not.toBe(palette.pri);
    for (const surface of [palette.bg, palette.alt, palette.card])
      expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5);
    const { variables } = themeVariables(marquee);
    expect(variables["--sf-pri"]).toBe(palette.pri);
    expect(variables["--sf-pri-text"]).toBe(text);
    // A main colour that is readable is its own text colour.
    const himal = await loadTheme("HIMAL");
    expect(themeVariables(himal).variables["--sf-pri-text"]).toBe(
      himal[himal.mode].pri,
    );
  });

  it("knows where the palettes guests do not see fall short", async () => {
    // Copied from the design source as they are. Whoever adds a dark switch
    // has to fix these first: Corner's dark red is 4.4 to 1 on its card.
    const shortfalls: Record<string, string[]> = {};
    for (const name of themeNames) {
      const theme = await loadTheme(name);
      const other = theme.mode === "light" ? theme.dark : theme.light;
      const failed = contrastFailures(other).map((f) => f.name);
      if (failed.length > 0) shortfalls[name] = failed;
    }
    expect(shortfalls).toEqual({
      CORNER: ["main colour as text on a card"],
      DETOUR: ["badge text"],
      MARQUEE: ["main colour as text on a card"],
      STACK: [
        "main colour as text on the page",
        "main colour as text on a band",
        "main colour as text on a card",
        "button text",
      ],
      TAMARIND: [
        "main colour as text on the page",
        "main colour as text on a band",
      ],
    });
  });

  it("names the pair that fails", async () => {
    const { light } = await loadTheme("HIMAL");
    const failures = contrastFailures({ ...light, mut: "#C9B8A8" });
    expect(failures.map((f) => f.name)).toEqual([
      "quiet text on the page",
      "quiet text on a band",
      "quiet text on a card",
      "quiet text where a photo goes",
    ]);
  });

  it("keeps a brand colour that is readable as it is", async () => {
    const { light } = await loadTheme("HIMAL");
    const { palette, adjustments } = withBrandColour(light, "#1f5fbf");
    expect(palette.pri).toBe("#1F5FBF");
    expect(palette.on).toBe("#FFFFFF");
    expect(adjustments).toEqual([]);
  });

  it("darkens a pale brand colour on a light theme, and says so", async () => {
    const { light } = await loadTheme("HIMAL");
    const { palette, adjustments } = withBrandColour(light, "#FFD23F");
    for (const surface of [light.bg, light.alt, light.card])
      expect(contrast(palette.pri, surface)).toBeGreaterThanOrEqual(
        minimumContrast,
      );
    expect(contrast(palette.on, palette.pri)).toBeGreaterThanOrEqual(
      minimumContrast,
    );
    expect(adjustments).toEqual([
      expect.objectContaining({
        role: "pri",
        from: "#FFD23F",
        to: palette.pri,
      }),
    ]);
  });

  it("lightens a dark brand colour on a dark theme", async () => {
    const { dark } = await loadTheme("TABLE");
    const { palette, adjustments } = withBrandColour(dark, "#3A0D16");
    expect(contrast(palette.pri, dark.card)).toBeGreaterThanOrEqual(
      minimumContrast,
    );
    expect(adjustments.map((a) => a.role)).toContain("pri");
  });

  it("changes the button text when the theme's would be unreadable", async () => {
    const { dark } = await loadTheme("TABLE");
    // Table's dark button text is near black. A pale brand colour is fine
    // with it; a mid one that passes as text needs another button text.
    const { palette, adjustments } = withBrandColour(
      { ...dark, on: "#FFFFFF" },
      "#E9D9A6",
    );
    expect(contrast(palette.on, palette.pri)).toBeGreaterThanOrEqual(
      minimumContrast,
    );
    expect(adjustments).toEqual([
      expect.objectContaining({ role: "on", from: "#FFFFFF" }),
    ]);
  });

  it.each([undefined, "", "red", "#12", "#GGGGGG", "url(x)"])(
    "ignores a brand colour that is not a hex value: %s",
    async (value) => {
      const { light } = await loadTheme("CORNER");
      expect(withBrandColour(light, value)).toEqual({
        palette: light,
        adjustments: [],
      });
    },
  );

  it("always finds readable values, whatever the brand colour", async () => {
    for (const name of themeNames) {
      const theme = await loadTheme(name);
      for (const palette of [theme.light, theme.dark])
        for (const brand of [
          "#000000",
          "#FFFFFF",
          "#808080",
          "#FF00FF",
          "#00FF00",
          "#777777",
        ]) {
          const fitted = withBrandColour(palette, brand).palette;
          const failed = contrastFailures(fitted).map((f) => f.name);
          expect(failed.filter((f) => /main colour|button/.test(f))).toEqual(
            [],
          );
        }
    }
  });

  it("writes the fitted brand colour into the page's values", async () => {
    const { variables, adjustments } = themeVariables(
      await loadTheme("HIMAL"),
      "#FFD23F",
    );
    expect(variables["--sf-pri"]).not.toBe("#FFD23F");
    expect(adjustments).toHaveLength(1);
  });
});

describe("the themes on file", () => {
  const files = import.meta.glob<Record<string, ThemeInput>>("./data/*.ts", {
    eager: true,
  });
  const all = Object.values(files).flatMap((file) => Object.values(file));

  it("are all 20, in the checked shape", () => {
    expect(all).toHaveLength(20);
    for (const input of all)
      expect(themeSchema.safeParse(input).error?.issues).toBeUndefined();
  });

  it("are all switched on, so each is held to the contrast rule above", () => {
    expect(
      all
        .map((input) => input.id.toUpperCase())
        .filter((id) => !isThemeName(id)),
    ).toEqual([]);
    expect(themeNames).toHaveLength(20);
  });
});
