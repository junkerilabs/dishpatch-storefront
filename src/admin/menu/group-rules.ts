import { ApiProblem } from "@/api/http";
import { formatMoney } from "@/lib/money";
import { menuProblem } from "./menu-rules";

/** The most choices a group may offer or ask for, as in the backend. */
export const maxChoicesInGroup = 50;

type Limits = {
  minChoices?: number;
  maxChoices?: number | null;
  repeatable?: boolean;
};

/** "Required" when a guest must pick something. */
export const needWords = (group: Limits) =>
  (group.minChoices ?? 0) > 0 ? "Required" : "Optional";

/** A group's rule in plain words: "Choose 1", "Up to 3", "Choose any". */
export function ruleWords(group: Limits) {
  const words = limitWords(group);
  return group.repeatable ? `${words}, multiple quantities allowed` : words;
}

function limitWords(group: Limits) {
  const min = group.minChoices ?? 0;
  const max = group.maxChoices ?? undefined;
  if (min > 0 && max === min) return `Choose ${min}`;
  if (min > 0 && max === undefined) return `Choose ${min} or more`;
  if (min > 0) return `Choose ${min} to ${max}`;
  if (max === undefined) return "Choose any";
  return `Up to ${max}`;
}

/** A whole number as typed, or nothing. Empty is nothing too. */
export function typedCount(text: string): number | undefined {
  const clean = text.trim();
  return /^\d{1,3}$/.test(clean) ? Number(clean) : undefined;
}

/**
 * Why a guest could never meet these rules with this many choices, or
 * nothing when they can. The backend checks the same. Only staff repeat a
 * choice, so the fewest has to be met on the website without that.
 */
export function rulesProblem(
  min: number,
  max: number | undefined,
  offered: number,
  repeatable = false,
): string | undefined {
  const choices = `${offered} modifier${offered === 1 ? "" : "s"}`;
  if (min > offered)
    return `The minimum is ${min}, but the set has ${choices}. Add modifiers or lower the minimum.`;
  if (max !== undefined && max < min)
    return `The maximum (${max}) can’t be less than the minimum (${min}).`;
  if (max !== undefined && max < 1)
    return "The maximum must be at least 1. Leave blank for no limit.";
  if (max !== undefined && max > offered && !repeatable)
    return `The maximum is ${max}, but the set has ${choices}. Add modifiers, lower the maximum or allow multiple quantities.`;
  return undefined;
}

/** An extra price as the backend takes it ("1.50"); empty means free. */
export function typedDelta(text: string): string | undefined {
  const clean = text.trim().replace(/^\+/, "").replace("$", "");
  if (clean === "") return "0.00";
  if (!/^-?\d{1,6}(\.\d{1,2})?$/.test(clean)) return undefined;
  return Number(clean).toFixed(2);
}

/** "+$1.00", "−$0.50", or "No extra". The amount is only formatted. */
export function deltaWords(delta: string | undefined, currency?: string) {
  if (!delta || /^-?0*(\.0*)?$/.test(delta)) return "No extra";
  const less = delta.startsWith("-");
  const amount = less ? delta.slice(1) : delta;
  const shown = currency ? formatMoney({ amount, currency }) : amount;
  return `${less ? "−" : "+"}${shown}`;
}

/** What to tell the person when a group or choice is refused. */
export function groupProblem(error: unknown): string {
  if (error instanceof ApiProblem) {
    if (error.code === "MODIFIER_LIMITS_INVALID")
      return "This leaves too few modifiers for the set’s minimum or maximum. Add modifiers or edit the set first.";
    if (error.code === "MODIFIER_GROUP_NOT_SHARED")
      return "Only modifiers in a modifier set for all locations can be sold out at one location.";
    if (error.code === "MENU_LIMIT_REACHED")
      return "This menu has the most modifier sets allowed. Archive one first.";
  }
  return menuProblem(error);
}
