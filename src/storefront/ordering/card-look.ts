import type { Appearance } from "@stripe/stripe-js";

/**
 * Apple Pay and Google Pay stand two of Stripe's units apart. At Stripe's own
 * 4 px that is 8 px, the least Google allows, and two dark buttons read as
 * one. Nothing else moves them, so the unit is larger and the card's fields,
 * which are measured in it too, are given the room they had.
 */
const spacing = {
  spacingUnit: "7px",
  gridColumnSpacing: "12px",
  gridRowSpacing: "12px",
  labelSpacing: "4px",
};
const rules = { ".Input": { padding: "12px" } };

/** The theme's colours and corners, for Stripe's own fields and buttons. */
export function appearanceFrom(element: Element | null): Appearance {
  if (!element) return {};
  const style = getComputedStyle(element);
  const read = (name: string) => style.getPropertyValue(name).trim();
  const variables = {
    colorPrimary: read("--sf-pri"),
    colorBackground: read("--sf-bg"),
    colorText: read("--sf-ink"),
    colorTextSecondary: read("--sf-mut"),
    borderRadius: read("--sf-rb"),
    fontFamily: read("--sf-font-body"),
    ...spacing,
  };
  return {
    rules,
    variables: Object.fromEntries(
      // Stripe wants plain values: leave out what the theme does not set
      // or sets with a CSS function Stripe cannot read.
      Object.entries(variables).filter(
        ([, value]) => value && !value.includes("("),
      ),
    ),
  };
}
