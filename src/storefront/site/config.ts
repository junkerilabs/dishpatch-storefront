import { z } from "zod";
import {
  defaultThemeName,
  isThemeName,
  type ThemeName,
} from "@/storefront/theme";
import { themeLooks } from "@/storefront/theme/looks";
import {
  footers,
  headers,
  knownThemes,
  menus,
  sectionTypes,
  tops,
} from "./options";

// The browser tests' picture storage is on this computer, without HTTPS. Its
// photos reach a page through this server's image service (next.config.ts
// takes a picture host without HTTPS only on localhost).
const resized = process.env.NEXT_PUBLIC_PHOTO_RESIZE_ORIGIN ?? "";
const testPictures = resized.startsWith("http://") ? `${resized}/` : undefined;
/** Pictures and videos are served over HTTPS or not at all. */
const mediaUrl = z
  .string()
  .max(2048)
  .refine(
    (url) =>
      /^https:\/\/[^\s/?#][^\s]*$/.test(url) ||
      (testPictures !== undefined &&
        url.startsWith(testPictures) &&
        !/\s/.test(url)),
  );
/** Whether a photo's address is one a page may draw. */
export const isPictureUrl = (url: string) => mediaUrl.safeParse(url).success;
/** A link is HTTPS, or a path on this site. Never "//host" or "javascript:". */
const linkUrl = z
  .string()
  .regex(/^(?:https:\/\/[^\s/?#][^\s]*|\/(?:[^\s/\\][^\s]*)?)$/)
  .max(2048);
// The owner's text is plain. React escapes it, so no markup can come through.
const line = (max: number) => z.string().trim().min(1).max(max);

/**
 * The look: one name from each fixed list. A Dishpatch operator sets it, in
 * the operator console. The owner cannot.
 */
export const lookSchema = z.strictObject({
  theme: z.enum(knownThemes),
  header: z.enum(headers),
  top: z.enum(tops),
  footer: z.enum(footers),
  // How the menu page is laid out. Left out, the theme's own is used.
  menu: z.enum(menus).optional(),
});

/**
 * How the admin's Website screen asks for a field: its form is built from
 * these schemas, so a field or a section added here needs no new form.
 */
export type FieldControl =
  | "line"
  | "lines"
  | "picture"
  | "pictures"
  | "video"
  | "link"
  | "dish"
  | "items";
const ask = (title: string, control: FieldControl, description?: string) => ({
  title,
  control,
  ...(description ? { description } : {}),
});

export const itemSchema = z.object({
  title: line(200)
    .optional()
    .meta(ask("Title", "line", "A name, a question or a caption.")),
  text: line(2000).optional().meta(ask("Words", "lines")),
  imageUrl: mediaUrl.optional().meta(ask("Photo", "picture")),
  linkUrl: linkUrl
    .optional()
    .meta(
      ask(
        "Link",
        "link",
        "A page of your site, such as /menu, or a full https:// address.",
      ),
    ),
  menuItemId: z
    .uuid()
    .optional()
    .meta(ask("Dish", "dish", "A dish from your menu.")),
});

export const sectionSchema = z.object({
  type: z.enum(sectionTypes),
  enabled: z.boolean(),
  // Which operator's block an HTML_BLOCK section shows. Never asked for.
  blockId: z.uuid().optional(),
  heading: line(120).optional().meta(ask("Heading", "line")),
  text: line(4000).optional().meta(ask("Words", "lines")),
  imageUrl: mediaUrl.optional().meta(ask("Photo", "picture")),
  couponCode: line(50)
    .optional()
    .meta(
      ask(
        "Promo code",
        "line",
        "The code an offer names. Make the code itself under Rewards and promos.",
      ),
    ),
  items: z
    .array(itemSchema)
    .max(30)
    .default([])
    .meta(
      ask(
        "Items",
        "items",
        "What the section lists, in order: dishes, photos, questions.",
      ),
    ),
});

/**
 * The content: the top of the home page and its sections, in order, each on
 * or off. The owner sets it, on the admin's Website screen.
 */
export const contentSchema = z.object({
  top: z
    .object({
      heading: line(120).optional().meta(ask("Heading", "line")),
      text: line(500).optional().meta(ask("Words", "lines")),
      imageUrls: z
        .array(mediaUrl)
        .max(10)
        .default([])
        .meta(ask("Photos", "pictures", "Up to 10, shown in this order.")),
      videoUrl: mediaUrl
        .optional()
        .meta(
          ask(
            "Video",
            "video",
            "The full https:// address of a video file. It plays without sound.",
          ),
        ),
    })
    .default({ imageUrls: [] }),
  sections: z.array(sectionSchema).default([]),
});

export const siteConfigSchema = z.object({
  look: lookSchema,
  content: contentSchema,
  publishedAt: z.iso.datetime({ offset: true }).optional(),
});

export type SiteLook = Omit<z.infer<typeof lookSchema>, "theme"> & {
  /** Always a theme this version can draw. */
  theme: ThemeName;
};
export type SiteSection = z.infer<typeof sectionSchema>;
export type SiteSectionItem = z.infer<typeof itemSchema>;
export type SiteContent = z.infer<typeof contentSchema>;
/**
 * An operator's own HTML for the home page. The backend cleaned it before
 * saving: no scripts, forms or event attributes.
 */
export const htmlBlockSchema = z.object({
  id: z.uuid(),
  html: z.string().max(50000),
  width: z.enum(["PAGE_COLUMN", "EDGE_TO_EDGE"]).default("PAGE_COLUMN"),
});
export type SiteHtmlBlock = z.infer<typeof htmlBlockSchema>;
export type SiteConfig = {
  look: SiteLook;
  content: SiteContent;
  /** The blocks the design's HTML_BLOCK sections name, by id. */
  htmlBlocks?: SiteHtmlBlock[];
  publishedAt?: string;
};

/** What a restaurant gets when it has no design, or one that cannot be read. */
export const defaultSiteConfig: SiteConfig = {
  look: {
    theme: defaultThemeName,
    header: "CLASSIC",
    top: "STILL_PHOTO",
    footer: "SIMPLE",
  },
  content: { top: { imageUrls: [] }, sections: [] },
};

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** Drops the members of an object that are null, as the backend may send. */
const present = (value: unknown) =>
  Object.fromEntries(
    Object.entries(record(value)).filter(([, member]) => member != null),
  );

/**
 * Reads a design as the backend sent it into one the site can always draw.
 * Anything this version does not know is replaced by a safe default, or left
 * out, and `report` is told its name. It never throws: a design that cannot
 * be read must not take a restaurant's site down.
 */
export function readSiteDesign(
  raw: unknown,
  report: (problem: string) => void,
): SiteConfig {
  const design = record(raw);
  if (raw === undefined || raw === null) report("no design");

  const rawLook = record(design.look);
  const pick = <T extends string>(
    name: keyof SiteLook,
    known: readonly T[],
    fallback: T,
  ): T => {
    const value = rawLook[name];
    if (known.includes(value as T)) return value as T;
    // A design that names none takes the theme's own, which is no fault.
    if (value != null)
      report(`${name} ${JSON.stringify(value)}, using ${fallback}`);
    return fallback;
  };
  const defaults = defaultSiteConfig.look;
  const theme = rawLook.theme;
  if (!isThemeName(theme))
    report(
      knownThemes.includes(theme as never)
        ? `theme ${theme} is not built yet, using ${defaults.theme}`
        : `theme ${JSON.stringify(theme)}, using ${defaults.theme}`,
    );
  const own = isThemeName(theme) ? themeLooks[theme] : defaults;
  const look: SiteLook = {
    theme: isThemeName(theme) ? theme : defaults.theme,
    header: pick("header", headers, own.header),
    top: pick("top", tops, own.top),
    footer: pick("footer", footers, own.footer),
  };
  // The menu page's layout: kept only when it is one this version can draw.
  // `menuLayoutOf` gives the theme's own for a design that names none.
  if (menus.includes(rawLook.menu as never))
    look.menu = rawLook.menu as SiteLook["menu"];
  else if (rawLook.menu != null)
    report(`menu ${JSON.stringify(rawLook.menu)}, using the theme's own`);

  const rawContent = record(design.content);
  const rawTop = present(rawContent.top);
  const top = contentSchema.shape.top.safeParse({
    ...rawTop,
    // One bad picture must not cost the heading.
    imageUrls: (Array.isArray(rawTop.imageUrls) ? rawTop.imageUrls : []).filter(
      (url) => mediaUrl.safeParse(url).success,
    ),
  });
  if (!top.success) report("the top of the home page, left empty");

  const sections: SiteSection[] = [];
  const rawSections = Array.isArray(rawContent.sections)
    ? rawContent.sections
    : [];
  for (const rawSection of rawSections) {
    const fields = present(rawSection);
    const items = (Array.isArray(fields.items) ? fields.items : []).map(
      present,
    );
    const section = sectionSchema.safeParse({ ...fields, items });
    if (section.success) sections.push(section.data);
    else report(`section ${JSON.stringify(fields.type)}, left out`);
  }

  const htmlBlocks: SiteHtmlBlock[] = [];
  for (const rawBlock of Array.isArray(design.htmlBlocks)
    ? design.htmlBlocks
    : []) {
    const block = htmlBlockSchema.safeParse(present(rawBlock));
    if (block.success) htmlBlocks.push(block.data);
    else report("an HTML block, left out");
  }

  const publishedAt = z.iso
    .datetime({ offset: true })
    .safeParse(design.publishedAt);
  return {
    look,
    ...(htmlBlocks.length > 0 ? { htmlBlocks } : {}),
    content: {
      top: top.success ? top.data : { imageUrls: [] },
      sections,
    },
    ...(publishedAt.success ? { publishedAt: publishedAt.data } : {}),
  };
}
