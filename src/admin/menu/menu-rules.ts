import type { CategoryResponse, ItemResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { problemText } from "../problems";

/**
 * A restaurant's menu has two kinds of part. One is shared: every location
 * shows it, and only an owner changes it. The other is a location's own:
 * only that location shows it, and its managers change it too.
 */
export type Part = "shared" | "own";

/** A list with one entry moved from one place to another. */
export function move<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from < 0 || from >= next.length) return next;
  const [taken] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, taken as T);
  return next;
}

/** The If-Match value for a record read in a list: its version, quoted. */
export function versionTag(record: { version?: number }) {
  return record.version === undefined ? undefined : `"${record.version}"`;
}

/** Whether an item's name or description holds every word searched for. */
export function matches(item: ItemResponse, search: string) {
  const text = `${item.name ?? ""} ${item.description ?? ""}`.toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
}

const many = (count: number, one: string, more = `${one}s`) =>
  `${count} ${count === 1 ? one : more}`;

/** "32 items in 6 categories" */
export function menuCount(items: number, categories: number) {
  return `${many(items, "item")} in ${many(categories, "category", "categories")}`;
}

export const itemCount = (count: number) => many(count, "item");

/** Where a category sits among the others: "shown first on the menu". */
export function placeWords(index: number, total: number) {
  if (total <= 1) return "the only category on this menu";
  if (index === 0) return "shown first on the menu";
  if (index === total - 1) return "shown last on the menu";
  return `shown ${index + 1} of ${total} on the menu`;
}

/** Active ones in the menu's order, which is how the backend lists them. */
export const active = <T extends { archived?: boolean }>(list: readonly T[]) =>
  list.filter((entry) => !entry.archived);
export const archived = <T extends { archived?: boolean }>(
  list: readonly T[],
) => list.filter((entry) => entry.archived);

/** A typed price as the backend takes it ("12.50"), or nothing if it is not one. */
export function typedPrice(text: string): string | undefined {
  const clean = text.trim().replace(/^\$/, "");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(clean)) return undefined;
  return Number(clean).toFixed(2);
}

/** Who a change reaches, said the same way everywhere on the screen. */
export function reach(part: Part, locationName: string | undefined) {
  return part === "shared"
    ? "every location"
    : `${locationName ?? "this location"} only`;
}

/** Whether a category belongs to the part on screen. */
export function inPart(
  category: CategoryResponse,
  part: Part,
  locationId: string | undefined,
) {
  return part === "shared"
    ? !category.locationId
    : category.locationId === locationId;
}

/** What to tell the person when the menu refuses a change. */
export function menuProblem(error: unknown): string {
  if (error instanceof ApiProblem) {
    if (
      error.code === "CATEGORY_ORDER_MISMATCH" ||
      error.code === "ITEM_ORDER_MISMATCH"
    )
      return "The menu changed while you were moving this. The newer order is loaded; move it again.";
    if (error.code === "MENU_LIMIT_REACHED")
      return "This menu is full. Archive something first, then try again.";
    if (error.code === "CATEGORY_ARCHIVED")
      return "Its category is archived. Bring the category back first.";
    if (error.code === "ITEM_LOCATION_MISMATCH")
      return "This item belongs to another part of the menu than its category.";
    if (error.status === 412)
      return "Someone else changed this a moment ago. The newer version is loaded; try again.";
    if (error.status === 403)
      return "Your role does not allow this. Only an owner changes the menu every location shares.";
  }
  return problemText(error);
}
