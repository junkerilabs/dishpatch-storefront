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
  // Forno's headings are soft, heavy italics: the softness axis is needed.
  FORNO: [
    "@fontsource-variable/fraunces/soft-italic.css",
    "@fontsource-variable/figtree/wght.css",
  ],
  COMAL: [
    "@fontsource/bowlby-one/400.css",
    "@fontsource-variable/karla/wght.css",
  ],
  // Both of Saigon's fonts carry Vietnamese letters.
  SAIGON: [
    "@fontsource-variable/bricolage-grotesque/wght.css",
    "@fontsource/be-vietnam-pro/400.css",
    "@fontsource/be-vietnam-pro/500.css",
    "@fontsource/be-vietnam-pro/600.css",
    "@fontsource/be-vietnam-pro/700.css",
    "@fontsource/be-vietnam-pro/800.css",
  ],
} as const;

/** Where the site serves a theme's font stylesheet. */
export function themeFontsHref(name: keyof typeof themeFonts) {
  return `/theme-fonts/${name.toLowerCase()}.css`;
}
