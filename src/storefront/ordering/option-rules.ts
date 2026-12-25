import type { Dish, OptionGroup } from "@/storefront/site/dishes";

/** What a group still needs, in words, or undefined when it is satisfied. */
export function missing(
  group: OptionGroup,
  picked: readonly string[],
): string | undefined {
  const count = group.choices.filter((choice) =>
    picked.includes(choice.id),
  ).length;
  if (count >= group.min) return undefined;
  if (group.min === 1) return "Choose one";
  return count === 0
    ? `Choose ${group.min}`
    : `Choose ${group.min - count} more`;
}

/** "Choose 1", "Choose up to 3", "Choose 2 to 4": the group's rule in words. */
export function rule(group: OptionGroup): string {
  if (group.min === 0)
    return group.max === 1 ? "Choose up to 1" : `Choose up to ${group.max}`;
  if (group.min === group.max) return `Choose ${group.min}`;
  return `Choose ${group.min} to ${group.max}`;
}

/** One choice at a time, and exactly one needed: it behaves as a radio. */
export const single = (group: OptionGroup) =>
  group.min === 1 && group.max === 1;

/**
 * The picks after the guest presses a choice. A group that takes one swaps
 * to the new choice. A full group ignores a further one.
 */
export function toggled(
  group: OptionGroup,
  picked: readonly string[],
  choiceId: string,
): string[] {
  const choice = group.choices.find((one) => one.id === choiceId);
  if (!choice || choice.soldOut) return [...picked];
  const inGroup = group.choices.map((one) => one.id);
  const mine = picked.filter((id) => inGroup.includes(id));
  const others = picked.filter((id) => !inGroup.includes(id));
  if (mine.includes(choiceId))
    return single(group) ? [...picked] : picked.filter((id) => id !== choiceId);
  if (group.max === 1) return [...others, choiceId];
  if (mine.length >= group.max) return [...picked];
  return [...picked, choiceId];
}

/** The picks that still exist on the dish and can be ordered. */
export function stillValid(dish: Dish, picked: readonly string[]): string[] {
  const open = dish.groups.flatMap((group) =>
    group.choices
      .filter((choice) => !choice.soldOut)
      .map((choice) => choice.id),
  );
  return picked.filter((id) => open.includes(id));
}

/** The first group that still needs a choice. */
export const firstMissing = (dish: Dish, picked: readonly string[]) =>
  dish.groups.find((group) => missing(group, picked));
