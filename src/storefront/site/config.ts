import { z } from "zod";
import {
  defaultThemeName,
  isThemeName,
  type ThemeName,
} from "@/storefront/theme";
import { themeLooks } from "@/storefront/theme/looks";
import { footers, headers, knownThemes, sectionTypes, tops } from "./options";

/** Pictures and videos are served over HTTPS or not at all. */
const mediaUrl = z
  .string()
  .regex(/^https:\/\/[^\s/?#][^\s]*$/)
  .max(2048);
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
});

const itemSchema = z.object({
  title: line(200).optional(),
  text: line(2000).optional(),
  imageUrl: mediaUrl.optional(),
  linkUrl: linkUrl.optional(),
  menuItemId: z.uuid().optional(),
});

export const sectionSchema = z.object({
  type: z.enum(sectionTypes),
  enabled: z.boolean(),
  heading: line(120).optional(),
  text: line(4000).optional(),
  imageUrl: mediaUrl.optional(),
  couponCode: line(50).optional(),
  items: z.array(itemSchema).max(30).default([]),
});

/**
 * The content: the top of the home page and its sections, in order, each on
 * or off. The owner sets it, on the admin's Website screen.
 */
export const contentSchema = z.object({
  top: z
    .object({
      heading: line(120).optional(),
      text: line(500).optional(),
      imageUrls: z.array(mediaUrl).max(10).default([]),
      videoUrl: mediaUrl.optional(),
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
export type SiteConfig = {
  look: SiteLook;
  content: SiteContent;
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

  const publishedAt = z.iso
    .datetime({ offset: true })
    .safeParse(design.publishedAt);
  return {
    look,
    content: {
      top: top.success ? top.data : { imageUrls: [] },
      sections,
    },
    ...(publishedAt.success ? { publishedAt: publishedAt.data } : {}),
  };
}
