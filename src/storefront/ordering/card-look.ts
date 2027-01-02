import type { Appearance } from "@stripe/stripe-js";

/**
 * The room between Stripe's fields, and between the Apple Pay and Google Pay
 * buttons. Google asks for 8 px around its button and Apple for a tenth of
 * its height; at just that, two dark buttons side by side read as one.
 */
const gap = "12px";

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
    gridColumnSpacing: gap,
    gridRowSpacing: gap,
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
