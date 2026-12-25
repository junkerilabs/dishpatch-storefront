/**
 * The font files each theme needs, as stylesheets inside the font packages.
 * scripts/theme-fonts.ts turns each list into one stylesheet the site serves,
 * so a guest downloads the fonts of one theme and a build needs no network.
 * This file imports nothing, so that script can read it directly.
 */
export const themeFonts = {
  HIMAL: [
    "@fontsource/yatra-one/400.css",
    "@fontsource/mukta/400.css",
    "@fontsource/mukta/500.css",
    "@fontsource/mukta/600.css",
    "@fontsource/mukta/700.css",
    "@fontsource/mukta/800.css",
  ],
  CORNER: [
    "@fontsource/alfa-slab-one/400.css",
    "@fontsource-variable/libre-franklin/wght.css",
  ],
  TABLE: [
    "@fontsource-variable/newsreader/opsz.css",
    "@fontsource-variable/newsreader/opsz-italic.css",
    "@fontsource-variable/albert-sans/wght.css",
  ],
  MARQUEE: [
    "@fontsource/anton/400.css",
    "@fontsource-variable/schibsted-grotesk/wght.css",
  ],
  // Stack's headings are wide, heavy italics: the width axis is needed.
  STACK: [
    "@fontsource-variable/archivo/standard.css",
    "@fontsource-variable/archivo/standard-italic.css",
  ],
  SMOKE: [
    "@fontsource/holtwood-one-sc/400.css",
    "@fontsource-variable/work-sans/wght.css",
  ],
} as const;

/** Where the site serves a theme's font stylesheet. */
export function themeFontsHref(name: keyof typeof themeFonts) {
  return `/theme-fonts/${name.toLowerCase()}.css`;
}
