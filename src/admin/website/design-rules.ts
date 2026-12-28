import type { z } from "zod";
import type {
  DesignRequestResponse,
  ManagedSiteDesignResponse,
  SiteContent as SentContent,
  SiteSectionType,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { platformName } from "@/lib/platform";
import {
  contentSchema,
  type FieldControl,
  itemSchema,
  sectionSchema,
} from "@/storefront/site/config";
import { sectionTypes } from "@/storefront/site/options";
import { problemText } from "../problems";

// ── The form, read from the site config's schema ───────────────────────

export type FormField = {
  name: string;
  label: string;
  hint?: string;
  control: FieldControl;
  /** The most characters a text takes, or the most entries a list holds. */
  max?: number;
};

// Only what is read from a schema here, whatever kind it is.
type AnySchema = {
  meta?: () => Record<string, unknown> | undefined;
  unwrap?: () => AnySchema;
  maxLength?: number | null;
  def?: {
    innerType?: AnySchema;
    checks?: { _zod?: { def?: { maximum?: number } } }[];
  };
};
/** The schema under "optional" and "default". */
const inner = (schema: AnySchema): AnySchema =>
  schema.def?.innerType ? inner(schema.def.innerType) : schema;
const mostOf = (schema: AnySchema) =>
  inner(schema).maxLength ??
  inner(schema).def?.checks?.find(
    (check) => check._zod?.def?.maximum !== undefined,
  )?._zod?.def?.maximum;

/**
 * The fields a schema asks the owner for: every member that says how to ask
 * for it. A member without that (a section's type, its on/off) is not asked.
 */
export function fieldsOf(shape: Record<string, unknown>): FormField[] {
  return Object.entries(shape).flatMap(([name, member]) => {
    const schema = member as AnySchema;
    const meta = schema.meta?.();
    if (typeof meta?.control !== "string") return [];
    return [
      {
        name,
        label: typeof meta.title === "string" ? meta.title : name,
        hint:
          typeof meta.description === "string" ? meta.description : undefined,
        control: meta.control as FieldControl,
        max: mostOf(schema) ?? undefined,
      },
    ];
  });
}

export const sectionFields = fieldsOf(sectionSchema.shape);
export const itemFields = fieldsOf(itemSchema.shape);
export const topFields = fieldsOf(
  (
    inner(
      contentSchema.shape.top as unknown as AnySchema,
    ) as unknown as z.ZodObject
  ).shape,
);
export const MOST_SECTIONS = 20;

export type SectionType = (typeof sectionTypes)[number];
const names: Record<SectionType, string> = {
  FEATURED_DISHES: "Featured dishes",
  DISH_SPOTLIGHTS: "Dish spotlights",
  OFFER: "Offer of the week",
  MOVING_STRIP: "Moving strip",
  STORY: "Our story",
  GALLERY: "Photo gallery",
  REWARDS: "Rewards and app",
  REVIEWS: "Guest reviews",
  FEATURING: "As featured in",
  QUESTIONS: "Questions and answers",
  LOCATIONS: "Locations and hours",
  CATERING: "Catering",
  HTML_BLOCK: "HTML block",
};
/** A section's name. One the backend adds later is named from its code. */
export function sectionName(type: string | undefined) {
  const code = type ?? "";
  return (
    names[code as SectionType] ??
    (code
      ? `${code[0]}${code.slice(1).toLowerCase().replaceAll("_", " ")}`
      : "Section")
  );
}
/**
 * A block of HTML that an operator placed on the home page. The owner moves
 * it and shows or hides it; its words are the operator's to change.
 */
export const isOperatorBlock = (type: string | undefined) =>
  type === "HTML_BLOCK";
/** What an owner can add. An HTML block is added by an operator only. */
export const addableSections = sectionTypes
  .filter((type) => !isOperatorBlock(type))
  .map((type) => ({ value: type, label: names[type] }));
/** Kept in the design, but the site has nothing to draw for it yet. */
export const notDrawnYet = (type: string | undefined) =>
  type === "CATERING" || type === "HTML_BLOCK";

// ── The draft, as the form holds it ────────────────────────────────────

export type DraftItem = { key: string; [field: string]: string };
export type DraftSection = {
  key: string;
  type: string;
  enabled: boolean;
  /** An HTML block's own id. Sent back as it came. */
  blockId?: string;
  items: DraftItem[];
  /** Text fields by name: heading, text, imageUrl… */
  values: Record<string, string>;
};
export type Draft = {
  top: { values: Record<string, string>; imageUrls: string[] };
  sections: DraftSection[];
};

let nextKey = 0;
export const newKey = () => {
  nextKey += 1;
  return `k${nextKey}`;
};
const textOf = (from: object | undefined, fields: FormField[]) =>
  Object.fromEntries(
    fields
      .filter(({ control }) => control !== "items" && control !== "pictures")
      .map(({ name }) => {
        const value = (from as Record<string, unknown> | undefined)?.[name];
        return [name, typeof value === "string" ? value : ""];
      }),
  );

export function draftOf(content: SentContent | undefined): Draft {
  return {
    top: {
      values: textOf(content?.top, topFields),
      imageUrls: [...(content?.top?.imageUrls ?? [])],
    },
    sections: (content?.sections ?? []).map((section) => ({
      key: newKey(),
      type: section.type,
      enabled: section.enabled,
      ...(section.blockId ? { blockId: section.blockId } : {}),
      values: textOf(section, sectionFields),
      items: (section.items ?? []).map((item) => ({
        ...textOf(item, itemFields),
        key: newKey(),
      })),
    })),
  };
}

export function newSection(type: string): DraftSection {
  return {
    key: newKey(),
    type,
    enabled: true,
    values: textOf(undefined, sectionFields),
    items: [],
  };
}
export const newItem = (): DraftItem => ({
  ...textOf(undefined, itemFields),
  key: newKey(),
});

/** Only what has something in it: an empty field is left out. */
const filled = (values: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(values)
      .map(([name, value]) => [name, value.trim()])
      .filter(([name, value]) => name !== "key" && value !== ""),
  );

/** What is sent: the draft without its empty fields and empty items. */
export function contentOf(draft: Draft): SentContent {
  return {
    top: {
      ...filled(draft.top.values),
      imageUrls: draft.top.imageUrls,
    },
    sections: draft.sections.map((section) => ({
      ...filled(section.values),
      type: section.type as SiteSectionType,
      enabled: section.enabled,
      ...(section.blockId ? { blockId: section.blockId } : {}),
      items: section.items
        .map((item) => filled(item))
        .filter((item) => Object.keys(item).length > 0),
    })),
  };
}

/** Whether two drafts would send the same thing. */
export const sameDraft = (a: Draft, b: Draft) =>
  JSON.stringify(contentOf(a)) === JSON.stringify(contentOf(b));

/** A list with one entry moved to another place. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  if (
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= list.length ||
    to >= list.length
  )
    return [...list];
  const next = [...list];
  const [taken] = next.splice(from, 1);
  next.splice(to, 0, taken);
  return next;
}

/** "sections.2.items.0.linkUrl" to what is wrong there. */
export type DraftErrors = Record<string, string>;

const wrongWords = (field: FormField | undefined, code: string) => {
  if (code === "too_big")
    return field?.control === "items" || field?.control === "pictures"
      ? `At most ${field.max}.`
      : `Keep it to ${field?.max?.toLocaleString("en-US") ?? "fewer"} characters.`;
  if (field?.control === "link")
    return "Use a page of your site, such as /menu, or a full https:// address.";
  if (field?.control === "video" || field?.control === "picture")
    return "Use a full address that starts with https://";
  if (field?.control === "dish") return "Choose a dish from the menu.";
  return "This cannot be saved as it is.";
};

/** What in the draft the site could not take, by the site's own schema. */
export function checkDraft(draft: Draft): DraftErrors {
  const errors: DraftErrors = {};
  if (draft.sections.length > MOST_SECTIONS)
    errors.sections = `A home page holds at most ${MOST_SECTIONS} sections.`;
  const parsed = contentSchema.safeParse(contentOf(draft));
  if (parsed.success) return errors;
  for (const issue of parsed.error.issues) {
    const path = issue.path.map(String);
    const name = [...path].reverse().find((part) => !/^\d+$/.test(part));
    const fields =
      path[0] === "top"
        ? topFields
        : path.includes("items") && name !== "items"
          ? itemFields
          : sectionFields;
    const key = path.join(".");
    errors[key] ??= wrongWords(
      fields.find((field) => field.name === name),
      issue.code,
    );
  }
  return errors;
}

// ── Where the design stands ────────────────────────────────────────────

/** Who last changed the design and when, in words. */
export function lastChangeWords(
  design: ManagedSiteDesignResponse | undefined,
  day: (instant: string | undefined) => string,
) {
  const change = design?.lastChange;
  if (!change?.at) return undefined;
  const who = change.byOperator ? platformName : change.name || "someone";
  return `Last changed by ${who} on ${day(change.at)}`;
}

export const requestStatus = (request: DesignRequestResponse) =>
  request.status === "DONE"
    ? ({ label: "Done", tone: "ok" } as const)
    : ({ label: "Waiting", tone: "info" } as const);
export const REQUEST_MAX = 2000;

export function designProblem(error: unknown): string {
  if (error instanceof ApiProblem && error.status === 409)
    return `You already have as many open requests as ${platformName} takes at once. Wait until one is done.`;
  return problemText(error);
}
