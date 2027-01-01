import type { ItemResponse } from "@/api/generated/model";
import { type Mark, markOf } from "../kitchen-marks/marks";
import { needWords, ruleWords } from "./group-rules";
import { typedPrice } from "./menu-rules";

/** What the item form holds. The price is text, as typed. */
export type ItemForm = {
  name: string;
  description: string;
  price: string;
  categoryId: string;
  tags: string[];
} & Mark;

export const maxTags = 20;
export const maxTagLength = 50;

export function formOf(
  item: ItemResponse | undefined,
  categoryId = "",
): ItemForm {
  return {
    name: item?.name ?? "",
    description: item?.description ?? "",
    price: item?.price ?? "",
    categoryId: item?.categoryId ?? categoryId,
    tags: [...(item?.tags ?? [])],
    ...markOf(item),
  };
}

export type ItemErrors = { name?: string; price?: string; categoryId?: string };

export function checkForm(form: ItemForm): ItemErrors {
  return {
    name: form.name.trim() ? undefined : "Give the item a name.",
    price: typedPrice(form.price) ? undefined : "Enter a price, such as 12.50.",
    categoryId: form.categoryId ? undefined : "Choose a category.",
  };
}
export const hasErrors = (errors: ItemErrors) =>
  Object.values(errors).some(Boolean);

const sameTags = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((tag, index) => tag === b[index]);

/**
 * Only what changed, for a merge patch. The price goes as the string that
 * was typed, with two decimals: never as a number.
 */
export function changesOf(form: ItemForm, saved: ItemForm) {
  const price = typedPrice(form.price);
  return {
    ...(form.name.trim() !== saved.name ? { name: form.name.trim() } : {}),
    ...(form.description.trim() !== saved.description
      ? { description: form.description.trim() }
      : {}),
    ...(price && price !== typedPrice(saved.price) ? { price } : {}),
    ...(sameTags(form.tags, saved.tags) ? {} : { tags: form.tags }),
    ...(form.kitchenIcon === saved.kitchenIcon
      ? {}
      : { kitchenIcon: form.kitchenIcon }),
    ...(form.kitchenColor === saved.kitchenColor
      ? {}
      : { kitchenColor: form.kitchenColor }),
    ...(form.kitchenSlow === saved.kitchenSlow
      ? {}
      : { kitchenSlow: form.kitchenSlow }),
  };
}

export const isDirty = (form: ItemForm, saved: ItemForm) =>
  form.name !== saved.name ||
  form.description !== saved.description ||
  form.price !== saved.price ||
  form.categoryId !== saved.categoryId ||
  !sameTags(form.tags, saved.tags) ||
  form.kitchenIcon !== saved.kitchenIcon ||
  form.kitchenColor !== saved.kitchenColor ||
  form.kitchenSlow !== saved.kitchenSlow;

/** A label added to the list: trimmed, once, and within the limits. */
export function addTag(tags: readonly string[], typed: string): string[] {
  const tag = typed.trim().slice(0, maxTagLength);
  if (!tag || tags.length >= maxTags) return [...tags];
  if (tags.some((one) => one.toLowerCase() === tag.toLowerCase()))
    return [...tags];
  return [...tags, tag];
}

/** Labels other items already use, most used first, less the ones chosen. */
export function tagSuggestions(
  items: readonly ItemResponse[],
  chosen: readonly string[],
): string[] {
  const counts = new Map<string, number>();
  for (const item of items)
    for (const tag of item.tags ?? [])
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
  const taken = new Set(chosen.map((tag) => tag.toLowerCase()));
  return [...counts]
    .filter(([tag]) => !taken.has(tag.toLowerCase()))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tag]) => tag);
}

/** "Required · choose 1", "Optional · up to 3" */
export const groupRule = (group: {
  minChoices?: number;
  maxChoices?: number | null;
}) => `${needWords(group)} · ${ruleWords(group).toLowerCase()}`;
