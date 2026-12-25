import { expect, test } from "vitest";
import type { Dish } from "@/storefront/site/dishes";
import {
  dayInWords,
  inProgress,
  linesInWords,
  orderAgain,
} from "./orders-rules";

const dish = (id: string, more: Partial<Dish> = {}): Dish => ({
  id,
  name: `Dish ${id}`,
  soldOut: false,
  tags: [],
  groups: [],
  hasChoices: false,
  minQuantity: 1,
  maxQuantity: 20,
  ...more,
});
const curry = {
  id: "g1",
  name: "Curry",
  min: 1,
  max: 1,
  choices: [
    { id: "paneer", name: "Paneer", soldOut: false },
    { id: "jackfruit", name: "Jackfruit", soldOut: true },
  ],
};
const menu = new Map(
  [
    dish("momo"),
    dish("thukpa", { soldOut: true }),
    dish("thali", { groups: [curry] }),
  ].map((one) => [one.id, one]),
);

test("an order is in progress until it is collected, delivered or cancelled", () => {
  expect(inProgress({ status: "PREPARING" })).toBe(true);
  expect(inProgress({ status: "READY_FOR_PICKUP" })).toBe(true);
  for (const status of ["PICKED_UP", "DELIVERED", "CANCELLED"] as const)
    expect(inProgress({ status })).toBe(false);
});

test("an order's dishes and day read in words", () => {
  expect(
    linesInWords([
      { quantity: 1, itemName: "Jhol momo" },
      { quantity: 2, itemName: "Dal bhat" },
    ]),
  ).toBe("1 × Jhol momo · 2 × Dal bhat");
  // Late evening in Denver is already the next day in UTC.
  expect(dayInWords("2026-12-16T03:30:00Z", "America/Denver")).toBe(
    "Tuesday, December 15",
  );
  expect(dayInWords("not a date")).toBe("");
});

test("ordering again takes ids, quantities and choices, and no prices", () => {
  expect(
    orderAgain(
      [
        { itemId: "momo", itemName: "Momo", quantity: 2, unitPrice: "1.00" },
        {
          itemId: "thali",
          quantity: 1,
          modifiers: [{ choiceId: "paneer", priceDelta: "9.00" }],
          specialInstructions: "No onion",
        },
      ],
      menu,
    ),
  ).toEqual({
    add: [
      { itemId: "momo", choiceIds: [], quantity: 2, note: undefined },
      { itemId: "thali", choiceIds: ["paneer"], quantity: 1, note: "No onion" },
    ],
    leftOut: [],
  });
});

test("a dish that is gone, sold out, or whose choices changed is left out and named", () => {
  const { add, leftOut } = orderAgain(
    [
      { itemId: "archived", itemName: "Jhol momo", quantity: 1 },
      { itemId: "thukpa", itemName: "Thukpa", quantity: 1 },
      // Its choice is sold out today.
      {
        itemId: "thali",
        quantity: 1,
        modifiers: [{ choiceId: "jackfruit" }],
      },
      // Its choice no longer exists, and one is needed.
      { itemId: "thali", quantity: 1, modifiers: [{ choiceId: "old" }] },
      // No choice was kept with the line, and one is needed now.
      { itemId: "thali", quantity: 1 },
      { itemId: "momo", quantity: 1 },
    ],
    menu,
  );
  expect(add.map((line) => line.itemId)).toEqual(["momo"]);
  expect(leftOut).toEqual([
    { name: "Jhol momo", why: "gone" },
    { name: "Dish thukpa", why: "soldOut" },
    { name: "Dish thali", why: "choices" },
    { name: "Dish thali", why: "choices" },
    { name: "Dish thali", why: "choices" },
  ]);
});
