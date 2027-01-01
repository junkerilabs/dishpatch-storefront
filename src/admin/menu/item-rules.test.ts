import { describe, expect, it } from "vitest";
import {
  addTag,
  changesOf,
  checkForm,
  formOf,
  groupRule,
  hasErrors,
  isDirty,
  tagSuggestions,
} from "./item-rules";

const saved = formOf({
  name: "Jhol momo",
  description: "Sesame broth",
  price: "12.50",
  categoryId: "c1",
  tags: ["Halal"],
});

describe("the item form", () => {
  it("starts from the item, or empty in the category asked for", () => {
    expect(saved).toEqual({
      name: "Jhol momo",
      description: "Sesame broth",
      price: "12.50",
      categoryId: "c1",
      tags: ["Halal"],
      kitchenIcon: null,
      kitchenColor: null,
      kitchenSlow: null,
    });
    expect(formOf(undefined, "c2")).toEqual({
      name: "",
      description: "",
      price: "",
      categoryId: "c2",
      tags: [],
      kitchenIcon: null,
      kitchenColor: null,
      kitchenSlow: null,
    });
  });
  it("needs a name, a price and a category", () => {
    expect(checkForm(formOf(undefined))).toEqual({
      name: "Give the item a name.",
      price: "Enter a price, such as 12.50.",
      categoryId: "Choose a category.",
    });
    expect(hasErrors(checkForm(saved))).toBe(false);
    expect(checkForm({ ...saved, price: "twelve" }).price).toBeDefined();
    expect(checkForm({ ...saved, price: "12.505" }).price).toBeDefined();
  });
  it("sends a chosen icon, color or pace, and null to follow the category again", () => {
    const green = { ...saved, kitchenColor: "GREEN" as const };
    expect(isDirty(green, saved)).toBe(true);
    expect(changesOf(green, saved)).toEqual({ kitchenColor: "GREEN" });
    expect(changesOf(saved, green)).toEqual({ kitchenColor: null });
    const usual = { ...saved, kitchenSlow: false };
    expect(isDirty(usual, saved)).toBe(true);
    expect(changesOf(usual, saved)).toEqual({ kitchenSlow: false });
    expect(changesOf(saved, usual)).toEqual({ kitchenSlow: null });
  });
  it("sends only what changed, and the price as a string", () => {
    expect(changesOf(saved, saved)).toEqual({});
    const changes = changesOf(
      {
        ...saved,
        name: " Jhol momo (8) ",
        price: "13",
        tags: ["Halal", "Spicy"],
      },
      saved,
    );
    expect(changes).toEqual({
      name: "Jhol momo (8)",
      price: "13.00",
      tags: ["Halal", "Spicy"],
    });
    expect(typeof changes.price).toBe("string");
    // The same amount typed another way is no change.
    expect(changesOf({ ...saved, price: "12.5" }, saved)).toEqual({});
    // An emptied description is sent, so the backend removes it.
    expect(changesOf({ ...saved, description: "" }, saved)).toEqual({
      description: "",
    });
  });
  it("knows when something is not saved", () => {
    expect(isDirty(saved, saved)).toBe(false);
    expect(isDirty({ ...saved, tags: [] }, saved)).toBe(true);
    expect(isDirty({ ...saved, price: "12.5" }, saved)).toBe(true);
  });
});

describe("labels", () => {
  it("are added once, trimmed, and at most twenty", () => {
    expect(addTag(["Halal"], "  Vegan ")).toEqual(["Halal", "Vegan"]);
    expect(addTag(["Halal"], "halal")).toEqual(["Halal"]);
    expect(addTag(["Halal"], "  ")).toEqual(["Halal"]);
    const full = Array.from({ length: 20 }, (_, index) => `L${index}`);
    expect(addTag(full, "One more")).toEqual(full);
    expect(addTag([], "x".repeat(80))[0]).toHaveLength(50);
  });
  it("suggest the ones already in use, most used first", () => {
    const items = [
      { tags: ["Vegan", "Spicy"] },
      { tags: ["Spicy", "Halal"] },
      { tags: ["Spicy", "Vegan"] },
      {},
    ];
    expect(tagSuggestions(items, [])).toEqual(["Spicy", "Vegan", "Halal"]);
    expect(tagSuggestions(items, ["spicy"])).toEqual(["Vegan", "Halal"]);
  });
});

it("says a group's rule in plain words", () => {
  expect(groupRule({ minChoices: 1, maxChoices: 1 })).toBe(
    "Required · choose 1",
  );
  expect(groupRule({ minChoices: 1, maxChoices: 3 })).toBe(
    "Required · choose 1 to 3",
  );
  expect(groupRule({ minChoices: 0, maxChoices: 3 })).toBe(
    "Optional · up to 3",
  );
});
