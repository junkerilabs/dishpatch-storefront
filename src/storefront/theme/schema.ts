import { z } from "zod";

/** #RRGGBB, or #RRGGBBAA for a see-through line. */
const colour = z.string().regex(/^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i);
/** Anything CSS accepts for a length, a font or a background. Never guest input. */
const css = z.string().min(1).max(600);

/**
 * The colour roles every theme fills in. A section asks for a role, never for a
 * colour, so it looks right in any theme.
 */
export const paletteSchema = z.strictObject({
  /** Page background. */
  bg: colour,
  /** A second background, for bands that sit on the page. */
  alt: colour,
  /** Cards, sheets and floating bars. */
  card: colour,
  /** Body text. */
  ink: colour,
  /** Quieter text: descriptions and labels. */
  mut: colour,
  /** The brand's main colour: buttons, small headings, prices. */
  pri: colour,
  /** Text on the main colour. */
  on: colour,
  /** A second colour for strips and badges. */
  acc: colour,
  /** Text on the second colour. */
  onacc: colour,
  /** Hairlines and borders. */
  line: colour,
  /** What shows where a photo is still loading or missing. */
  slot: colour,
});

const band = z.strictObject({ height: css, background: css });

export const themeSchema = z.strictObject({
  id: z.string().regex(/^[a-z]+$/),
  name: z.string().min(1),
  /** The palette guests see. The other one is kept for a later dark switch. */
  mode: z.enum(["light", "dark"]),
  light: paletteSchema,
  dark: paletteSchema,
  type: z.strictObject({
    display: z.strictObject({
      family: css,
      weight: css,
      style: css.optional(),
      stretch: css.optional(),
      variation: css.optional(),
      transform: css.optional(),
      tracking: css,
      leading: css,
      /**
       * How wide an average letter is, as a share of the font size. Sets how
       * large a name can be and still fit the page in one line.
       */
      letterWidth: z.number().min(0.3).max(1.5).default(0.6),
    }),
    body: css,
    h1: css,
    h2: css,
    logo: css.default("28px"),
  }),
  radius: z.strictObject({
    /** Cards and panels. */
    base: css,
    /** Buttons and inputs. */
    button: css,
    /** Dish photos. */
    picture: css,
    /** The photo at the top of the home page. */
    hero: css.default("0px"),
    gallery: css.default("var(--sf-r)"),
    spotlight: css.default("var(--sf-r)"),
    /** The round or square "add" button on a dish. */
    plus: css.default("var(--sf-rb)"),
  }),
  button: z
    .strictObject({
      transform: css.default("none"),
      tracking: css.default("normal"),
      skew: css.default("none"),
    })
    .default({ transform: "none", tracking: "normal", skew: "none" }),
  /** The colour of the stressed words in a heading over the top photo. */
  emphasis: css.default("var(--sf-pri)"),
  decor: z.strictObject({
    /** A patterned band above the header, and one above the footer. */
    top: band.optional(),
    bottom: band.optional(),
    /** Behind the top photo while it loads. */
    heroGradient: css.default("var(--sf-slot)"),
    /** Darkens the top photo so white text stays readable. */
    scrim: css.default(
      "linear-gradient(90deg,#000000B8 0%,#00000055 46%,#00000000 78%)",
    ),
    /** The board a dish illustration sits on. */
    board: colour.default("#2C2622"),
    /**
     * Drawn patterns, from files in public/theme-art. Each is a CSS
     * background, and a theme without one leaves the plain colour.
     */
    art: z
      .strictObject({
        /** Behind the framed home page top. */
        hero: css.default("none"),
        /** Over the second background, behind the story and the reviews. */
        band: css.default("none"),
        /** Over the main colour, on the offer's card. */
        offer: css.default("none"),
        /** The moving strip: a band above its words and one under them. */
        strip: z
          .strictObject({
            top: band.optional(),
            padding: css.default("14px 0"),
            bottom: band.optional(),
          })
          .prefault({}),
      })
      .prefault({}),
  }),
  layout: z.strictObject({
    hero: z.enum(["bleed", "split", "type", "framed"]),
    heroAspect: css.default("1 / 1"),
    featured: z.enum(["square", "round", "tile", "list"]),
    spotlight: z.enum(["bleed", "inset"]),
    tiltStrip: z.boolean().default(false),
    flipStory: z.boolean().default(false),
    /**
     * How the "Over the photo" header sits on the home page's photo:
     * see-through with white links, or the logo on the photo and the links
     * in a card-coloured pill at the right.
     */
    overHeader: z.enum(["clear", "pill"]).default("clear"),
    /** The Simple footer: the logo beside the links, or everything centred. */
    simpleFooter: z.enum(["row", "centered"]).default("row"),
  }),
});

export type Palette = z.infer<typeof paletteSchema>;
/** A theme as it is written down, with the optional parts left out. */
export type ThemeInput = z.input<typeof themeSchema>;
/** A theme with every default filled in. */
export type Theme = z.infer<typeof themeSchema>;
