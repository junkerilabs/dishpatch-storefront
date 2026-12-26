import { currencyPlaces, minorUnits } from "./payment-rules";

/**
 * The tip for a percentage of the order's subtotal, as the amount to send.
 *
 * This is the one sum on money this site does, agreed with Manish: the
 * backend takes a tip only as an amount and names none per percentage. It is
 * done in whole cents, never in fractions, and rounded half up. The server
 * still prices the order with it, refuses a tip below zero or with too many
 * decimals, and its total is the one shown and charged.
 */
export function tipFor(
  subtotal: string | undefined,
  currency: string | undefined,
  percent: number,
): string | undefined {
  if (!currency || !Number.isInteger(percent) || percent <= 0 || percent > 100)
    return undefined;
  const units = minorUnits(subtotal, currency);
  const places = currencyPlaces(currency);
  if (units === undefined || places === undefined) return undefined;
  // Whole numbers throughout: cents times a whole percentage, then to the
  // nearest cent. BigInt keeps a large subtotal exact.
  const tip = (BigInt(units) * BigInt(percent) + BigInt(50)) / BigInt(100);
  const digits = tip.toString().padStart(places + 1, "0");
  return places === 0
    ? digits
    : `${digits.slice(0, -places)}.${digits.slice(-places)}`;
}

/** The location's percentages that can be offered: whole, above 0, once each. */
export function tipPercentages(listed: number[] | undefined): number[] {
  return [...new Set(listed ?? [])].filter(
    (one) => Number.isInteger(one) && one > 0 && one <= 100,
  );
}
