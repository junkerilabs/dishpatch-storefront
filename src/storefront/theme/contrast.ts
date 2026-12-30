import type { Palette } from "./schema";

/** WCAG 2.2 AA for body text, which is what buttons and small headings use. */
export const minimumContrast = 4.5;

type Rgb = [number, number, number];

function rgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1, 7), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function hex([r, g, b]: Rgb) {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

function luminance(colour: string) {
  const [r, g, b] = rgb(colour).map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG contrast ratio of two solid colours, from 1 to 21. */
export function contrast(a: string, b: string) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

function mix(from: string, to: string, share: number) {
  const [a, b] = [rgb(from), rgb(to)];
  return hex(a.map((c, i) => c + (b[i] - c) * share) as Rgb);
}

/** Every place a palette puts text on a colour. Each must be readable. */
export function textPairs(
  p: Palette,
): [name: string, text: string, on: string][] {
  return [
    ["text on the page", p.ink, p.bg],
    ["text on a band", p.ink, p.alt],
    ["text on a card", p.ink, p.card],
    ["quiet text on the page", p.mut, p.bg],
    ["quiet text on a band", p.mut, p.alt],
    ["quiet text on a card", p.mut, p.card],
    // The word that stands in where a photo is missing.
    ["quiet text where a photo goes", p.mut, p.slot],
    ["main colour as text on the page", p.pri, p.bg],
    ["main colour as text on a band", p.pri, p.alt],
    ["main colour as text on a card", p.pri, p.card],
    ["button text", p.on, p.pri],
    ["badge text", p.onacc, p.acc],
  ];
}

/** The pairs in a palette that are too faint to read, with their ratio. */
export function contrastFailures(palette: Palette) {
  return textPairs(palette)
    .map(([name, text, on]) => ({ name, ratio: contrast(text, on) }))
    .filter(({ ratio }) => ratio < minimumContrast);
}

/**
 * A colour for where it is text: the colour itself when it is readable on the
 * theme's page, bands and cards, and otherwise moved towards the text colour
 * only as far as it needs.
 */
export function colourAsText(colour: string, palette: Palette) {
  const surfaces = [palette.bg, palette.alt, palette.card];
  const readable = (one: string) =>
    surfaces.every((surface) => contrast(one, surface) >= minimumContrast);
  const from = colour.slice(0, 7).toUpperCase();
  let text = from;
  for (let step = 1; step <= 50 && !readable(text); step++)
    text = mix(from, palette.ink, step / 50);
  return text;
}

/** The main colour where it is text. Buttons keep the main colour as it is. */
export const mainColourAsText = (palette: Palette) =>
  colourAsText(palette.pri, palette);

/**
 * The text pairs as guests see them: as `textPairs`, with the main colour's
 * text pairs in the colour text is drawn in. Buttons keep the main colour.
 */
export function shownTextPairs(palette: Palette) {
  const asText = mainColourAsText(palette);
  return textPairs(palette).map(
    ([name, text, on]): [name: string, text: string, on: string] =>
      name.startsWith("main colour as text")
        ? [name, asText, on]
        : [name, text, on],
  );
}

/** The pairs guests see that are too faint to read. */
export function shownContrastFailures(palette: Palette) {
  return shownTextPairs(palette)
    .map(([name, text, on]) => ({ name, ratio: contrast(text, on) }))
    .filter(({ ratio }) => ratio < minimumContrast);
}

export type BrandAdjustment = {
  role: "pri" | "on";
  from: string;
  to: string;
  reason: string;
};

/**
 * Puts a restaurant's own colour in the main-colour role. A colour that would
 * leave button text or small headings unreadable is moved towards the theme's
 * text colour, only as far as it needs, and each change is reported.
 */
export function withBrandColour(
  palette: Palette,
  brandColour: string | undefined,
): { palette: Palette; adjustments: BrandAdjustment[] } {
  if (!brandColour || !/^#[0-9a-f]{6}$/i.test(brandColour))
    return { palette, adjustments: [] };

  const adjustments: BrandAdjustment[] = [];
  const brand = brandColour.toUpperCase();
  const surfaces = [palette.bg, palette.alt, palette.card];
  const readable = (colour: string) =>
    surfaces.every((surface) => contrast(colour, surface) >= minimumContrast);

  let pri = brand;
  for (let step = 1; step <= 50 && !readable(pri); step++)
    pri = mix(brand, palette.ink, step / 50);
  if (pri !== brand)
    adjustments.push({
      role: "pri",
      from: brand,
      to: pri,
      reason: "too faint as text on the theme's backgrounds",
    });

  let on = palette.on;
  if (contrast(on, pri) < minimumContrast) {
    on = [palette.bg, palette.card, palette.ink, "#FFFFFF", "#000000"].reduce(
      (best, next) => (contrast(next, pri) > contrast(best, pri) ? next : best),
    );
    adjustments.push({
      role: "on",
      from: palette.on,
      to: on,
      reason: "button text was too faint on the brand colour",
    });
  }

  return { palette: { ...palette, pri, on }, adjustments };
}
