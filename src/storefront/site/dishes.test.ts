import { describe, expect, it } from "vitest";
import { readDishes } from "./dishes";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

describe("the dishes on the live menu", () => {
  const dishes = readDishes(
    {
      categories: [
        {
          items: [
            {
              id: id(1),
              name: "Dumplings",
              description: "Steamed",
              imageUrl: "https://images.example.test/dumplings.jpg",
              price: "12.50",
              available: true,
              modifierGroupIds: [id(7)],
            },
            { id: id(2), name: "Noodles", price: "14", available: false },
          ],
        },
        {
          items: [
            { id: id(3), name: "Curry", imageUrl: "http://example.test/a.jpg" },
            { name: "No id" },
            { id: id(4) },
          ],
        },
      ],
    },
    "USD",
  );

  it("finds each dish by id, across categories", () => {
    expect([...dishes.keys()]).toEqual([id(1), id(2), id(3)]);
  });

  it("shows the price the menu gave, as money", () => {
    expect(dishes.get(id(1))?.price).toBe("$12.50");
    expect(dishes.get(id(2))?.price).toBe("$14.00");
    expect(dishes.get(id(3))?.price).toBeUndefined();
  });

  it("knows a sold-out dish and a dish with choices", () => {
    expect(dishes.get(id(1))).toMatchObject({
      soldOut: false,
      hasChoices: true,
    });
    expect(dishes.get(id(2))).toMatchObject({
      soldOut: true,
      hasChoices: false,
    });
  });

  it("keeps a photo only when it is HTTPS", () => {
    expect(dishes.get(id(1))?.imageUrl).toBe(
      "https://images.example.test/dumplings.jpg",
    );
    expect(dishes.get(id(3))?.imageUrl).toBeUndefined();
  });

  it("shows no price when the currency is not known", () => {
    const [dish] = readDishes(
      { categories: [{ items: [{ id: id(1), name: "A", price: "5.00" }] }] },
      undefined,
    ).values();
    expect(dish.price).toBeUndefined();
  });

  it("is empty for no menu", () => {
    expect(readDishes(undefined, "USD").size).toBe(0);
  });
});
