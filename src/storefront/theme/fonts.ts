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
  // Latin letters only. Japanese comes from themeScriptFonts, when needed.
  KAITO: [
    "@fontsource/shippori-mincho/latin-500.css",
    "@fontsource/shippori-mincho/latin-ext-500.css",
    "@fontsource/zen-kaku-gothic-new/latin-400.css",
    "@fontsource/zen-kaku-gothic-new/latin-ext-400.css",
    "@fontsource/zen-kaku-gothic-new/latin-500.css",
    "@fontsource/zen-kaku-gothic-new/latin-ext-500.css",
    "@fontsource/zen-kaku-gothic-new/latin-700.css",
    "@fontsource/zen-kaku-gothic-new/latin-ext-700.css",
  ],
  // Both of Tamarind's fonts carry Devanagari, in a file of its own that a
  // browser fetches only for a page with such letters.
  TAMARIND: [
    "@fontsource/rozha-one/400.css",
    "@fontsource/hind/400.css",
    "@fontsource/hind/500.css",
    "@fontsource/hind/600.css",
    "@fontsource/hind/700.css",
  ],
  // Chinese comes from themeScriptFonts, when needed.
  LANTERN: [
    "@fontsource/dm-serif-display/400.css",
    "@fontsource-variable/figtree/wght.css",
  ],
  PANTRY: [
    "@fontsource-variable/gabarito/wght.css",
    "@fontsource-variable/onest/wght.css",
  ],
  BAKEHOUSE: [
    "@fontsource/young-serif/400.css",
    "@fontsource-variable/instrument-sans/wght.css",
  ],
  SPROUT: [
    "@fontsource-variable/bricolage-grotesque/wght.css",
    "@fontsource-variable/hanken-grotesk/wght.css",
  ],
  DETOUR: [
    "@fontsource/bungee/400.css",
    "@fontsource-variable/dm-sans/wght.css",
  ],
  OLEA: [
    "@fontsource/gloock/400.css",
    "@fontsource-variable/hanken-grotesk/wght.css",
  ],
  // Tiffin's headings are narrow: the width axis is needed.
  TIFFIN: [
    "@fontsource-variable/anek-latin/standard.css",
    "@fontsource-variable/instrument-sans/wght.css",
  ],
  // Dum's and Chowk's heading fonts carry Devanagari, in a file of its own.
  DUM: [
    "@fontsource-variable/eczar/wght.css",
    "@fontsource-variable/karla/wght.css",
  ],
  CHOWK: [
    "@fontsource-variable/baloo-2/wght.css",
    "@fontsource-variable/albert-sans/wght.css",
  ],
} as const;

/**
 * Japanese and Chinese fonts come as a hundred small files each, and the
 * stylesheet that lists them is too large to hold every page back for. The
 * site adds it only on a page that has such letters, and the browser then
 * fetches only the files those letters are in.
 */
export const themeScriptFonts: Partial<
  Record<keyof typeof themeFonts, readonly string[]>
> = {
  KAITO: [
    "@fontsource/shippori-mincho/500.css",
    // Two weights, to keep the list short. Medium Japanese shows as regular.
    "@fontsource/zen-kaku-gothic-new/400.css",
    "@fontsource/zen-kaku-gothic-new/700.css",
  ],
  LANTERN: ["@fontsource/noto-serif-sc/400.css"],
};

/** Japanese kana, Chinese characters and their full-width punctuation. */
export const scriptLetters =
  /[\u3000-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;

/** Where the site serves a theme's stylesheet for those letters, if any. */
export function themeScriptFontsHref(name: keyof typeof themeFonts) {
  return themeScriptFonts[name]
    ? `/theme-fonts/${name.toLowerCase()}-scripts.css`
    : undefined;
}

/** Where the site serves a theme's font stylesheet. */
export function themeFontsHref(name: keyof typeof themeFonts) {
  return `/theme-fonts/${name.toLowerCase()}.css`;
}
