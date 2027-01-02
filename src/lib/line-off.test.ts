import { expect, it } from "vitest";
import { lineOff } from "./line-off";

it.each([
  [{ kind: "FREE", units: 1, amount: "3.50" }, "Free (1 of 2)"],
  [{ kind: "PERCENT", value: "12.50", amount: "0.87" }, "12.5% off"],
  [{ kind: "PRICE", value: "3.00", units: 2, amount: "1.00" }, "Special price"],
  [{ kind: "AMOUNT", value: "1.00", units: 1, amount: "1.00" }, "Discount"],
] as const)("says what came off a dish with %j", (discount, text) => {
  expect(lineOff({ quantity: 2, discount }, "USD")).toEqual({
    text,
    amount: `-$${discount.amount}`,
  });
});

it("says nothing of a dish at its full price", () => {
  expect(lineOff({ quantity: 2 }, "USD")).toBeUndefined();
});

it("names a discount that came off by itself, and staff's in its place", () => {
  const automaticDiscount = { name: "Happy hour", amount: "2.00", units: 1 };
  expect(lineOff({ quantity: 2, automaticDiscount }, "USD")).toEqual({
    text: "Happy hour",
    amount: "-$2.00",
  });
  expect(
    lineOff(
      {
        quantity: 2,
        automaticDiscount,
        discount: { kind: "AMOUNT", amount: "1.00" },
      },
      "USD",
    )?.text,
  ).toBe("Discount");
});
