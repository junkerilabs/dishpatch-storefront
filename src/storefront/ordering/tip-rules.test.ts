import { expect, test } from "vitest";
import { tipFor, tipPercentages } from "./tip-rules";

test("a percentage of the subtotal, to the cent", () => {
  // The boards' own numbers.
  expect(tipFor("35.50", "USD", 10)).toBe("3.55");
  expect(tipFor("35.50", "USD", 15)).toBe("5.33");
  expect(tipFor("35.50", "USD", 18)).toBe("6.39");
  expect(tipFor("35.50", "USD", 20)).toBe("7.10");
  expect(tipFor("12.50", "USD", 15)).toBe("1.88");
  expect(tipFor("0.10", "USD", 10)).toBe("0.01");
  expect(tipFor("0.03", "USD", 10)).toBe("0.00");
  expect(tipFor("99999.99", "USD", 100)).toBe("99999.99");
});

test("half a cent rounds up, and no float error creeps in", () => {
  expect(tipFor("0.50", "USD", 1)).toBe("0.01");
  expect(tipFor("1.15", "USD", 30)).toBe("0.35");
  expect(tipFor("10.05", "USD", 10)).toBe("1.01");
});

test("the currency's own decimals are kept", () => {
  expect(tipFor("1350", "JPY", 10)).toBe("135");
  expect(tipFor("13.500", "KWD", 10)).toBe("1.350");
});

test("there is no amount without a subtotal, a currency or a real percentage", () => {
  expect(tipFor(undefined, "USD", 10)).toBeUndefined();
  expect(tipFor("abc", "USD", 10)).toBeUndefined();
  expect(tipFor("-5.00", "USD", 10)).toBeUndefined();
  expect(tipFor("12.50", undefined, 10)).toBeUndefined();
  expect(tipFor("12.50", "USD", 0)).toBeUndefined();
  expect(tipFor("12.50", "USD", -10)).toBeUndefined();
  expect(tipFor("12.50", "USD", 12.5)).toBeUndefined();
  expect(tipFor("12.50", "USD", 101)).toBeUndefined();
  expect(tipFor("12.50", "USD", Number.NaN)).toBeUndefined();
});

test("a tip is never negative and never has more decimals than the currency", () => {
  for (const subtotal of ["0.00", "0.01", "7.77", "123.45", "9999.99"])
    for (const percent of [1, 10, 15, 18, 20, 25, 100])
      expect(tipFor(subtotal, "USD", percent)).toMatch(/^\d+\.\d{2}$/);
});

test("only whole percentages above zero are offered, once each", () => {
  expect(tipPercentages([10, 15, 15, 20])).toEqual([10, 15, 20]);
  expect(tipPercentages([0, -5, 12.5, 200, 18])).toEqual([18]);
  expect(tipPercentages(undefined)).toEqual([]);
});
