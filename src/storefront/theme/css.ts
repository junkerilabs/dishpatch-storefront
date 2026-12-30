import {
  type BrandAdjustment,
  colourAsText,
  mainColourAsText,
  withBrandColour,
} from "./contrast";
import type { Theme } from "./schema";

/**
 * A theme as CSS variables. Sections and the shared classes in storefront.css
 * read these and nothing else, so a new theme is a new list of values.
 */
export function themeVariables(
  theme: Theme,
  brandColour?: string,
): { variables: Record<string, string>; adjustments: BrandAdjustment[] } {
  const { palette, adjustments } = withBrandColour(
    theme[theme.mode],
    brandColour,
  );
  const { type, radius, button, decor } = theme;
  const variables: Record<string, string> = {
    "color-scheme": theme.mode,
    ...Object.fromEntries(
      Object.entries(palette).map(([role, value]) => [`--sf-${role}`, value]),
    ),
    // The main colour where it is text, kept readable on every background.
    "--sf-pri-text": mainColourAsText(palette),
    // The red of an error message, kept readable the same way.
    "--sf-error": colourAsText("#E7000B", palette),
    "--sf-em": theme.emphasis,
    "--sf-font-display": type.display.family,
    "--sf-font-body": type.body,
    "--sf-display-weight": type.display.weight,
    "--sf-display-style": type.display.style ?? "normal",
    "--sf-display-stretch": type.display.stretch ?? "normal",
    "--sf-display-variation": type.display.variation ?? "normal",
    "--sf-display-transform": type.display.transform ?? "none",
    "--sf-display-tracking": type.display.tracking,
    "--sf-display-leading": type.display.leading,
    "--sf-letter-w": String(type.display.letterWidth),
    "--sf-h1": type.h1,
    "--sf-h2": type.h2,
    "--sf-logo": type.logo,
    "--sf-r": radius.base,
    "--sf-rb": radius.button,
    "--sf-rc": radius.picture,
    "--sf-rh": radius.hero,
    "--sf-rg": radius.gallery,
    "--sf-rs": radius.spotlight,
    "--sf-plus-r": radius.plus,
    "--sf-btn-transform": button.transform,
    "--sf-btn-tracking": button.tracking,
    "--sf-btn-skew": button.skew,
    "--sf-hero-grad": decor.heroGradient,
    "--sf-scrim": decor.scrim,
    "--sf-board": decor.board,
    "--sf-band-top": decor.top?.background ?? "none",
    "--sf-band-top-h": decor.top?.height ?? "0px",
    "--sf-band-bottom": decor.bottom?.background ?? "none",
    "--sf-band-bottom-h": decor.bottom?.height ?? "0px",
    "--sf-art-hero": decor.art.hero,
    "--sf-art-band": decor.art.band,
    "--sf-art-offer": decor.art.offer,
    "--sf-strip-top": decor.art.strip.top?.background ?? "none",
    "--sf-strip-top-h": decor.art.strip.top?.height ?? "0px",
    "--sf-strip-pad": decor.art.strip.padding,
    "--sf-strip-bottom": decor.art.strip.bottom?.background ?? "none",
    "--sf-strip-bottom-h": decor.art.strip.bottom?.height ?? "0px",
  };
  return { variables, adjustments };
}

/** The same variables as one CSS rule, for a style element in the page head. */
export function themeCss(variables: Record<string, string>) {
  const body = Object.entries(variables)
    .map(([name, value]) => `${name}:${value}`)
    .join(";");
  return `:root{${body}}`;
}
