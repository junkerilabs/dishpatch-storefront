import { expect, it } from "vitest";
import { appearanceFrom } from "./card-look";

it("keeps Stripe's buttons apart, and takes the theme's corners", () => {
  const card = document.createElement("div");
  card.style.setProperty("--sf-rb", "12px");
  card.style.setProperty("--sf-pri", "color-mix(in srgb, red, blue)");
  document.body.append(card);
  const { variables } = appearanceFrom(card);
  // Two units stand between the buttons.
  expect(variables).toMatchObject({ borderRadius: "12px", spacingUnit: "7px" });
  expect(variables).not.toHaveProperty("colorPrimary");
});
