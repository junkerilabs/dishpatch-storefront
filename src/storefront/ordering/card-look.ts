import type { Appearance } from "@stripe/stripe-js";

/** The theme's colours and corners, for Stripe's own fields. */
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
  };
  return {
    variables: Object.fromEntries(
      // Stripe wants plain values: leave out what the theme does not set
      // or sets with a CSS function Stripe cannot read.
      Object.entries(variables).filter(
        ([, value]) => value && !value.includes("("),
      ),
    ),
  };
}
