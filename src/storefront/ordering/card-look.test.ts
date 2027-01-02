import { expect, it } from "vitest";
import { appearanceFrom } from "./card-look";

it("keeps Stripe's buttons apart, and takes the theme's corners", () => {
  const card = document.createElement("div");
  card.style.setProperty("--sf-rb", "12px");
  card.style.setProperty("--sf-pri", "color-mix(in srgb, red, blue)");
  document.body.append(card);
  expect(appearanceFrom(card)).toEqual({
    variables: {
      borderRadius: "12px",
      gridColumnSpacing: "12px",
      gridRowSpacing: "12px",
    },
  });
});
