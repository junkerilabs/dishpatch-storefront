import { expect, it } from "vitest";
import { howPaid } from "./how-paid";

it.each([
  ["ONLINE", "card"],
  ["CASH_ON_PICKUP", "cash"],
  ["CASH_ON_DELIVERY", "cash"],
  ["CASH_AT_TILL", "till"],
  // An order from before the backend sent how it was paid.
  [undefined, "card"],
  ["DOORDASH", "other"],
  // Never taken for a card, whatever comes next.
  ["A_WAY_ADDED_LATER", "other"],
])("an order paid by %s is %s", (paymentMethod, way) => {
  expect(howPaid({ paymentMethod })).toBe(way);
});
