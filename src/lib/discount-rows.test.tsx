import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { DiscountRows } from "./discount-rows";

const rows = (
  discount: string | undefined,
  automaticDiscounts?: { name: string; amount: string }[],
) =>
  render(
    <dl>
      <DiscountRows
        totals={{ currency: "USD", discount, automaticDiscounts }}
        labelClass="label"
      />
    </dl>,
  ).container.textContent;

it("shows nothing when nothing is off", () => {
  expect(rows("0.00")).toBe("");
  expect(rows(undefined)).toBe("");
});

it("names the discount that is all there is off", () => {
  expect(rows("2.50", [{ name: "Happy hour", amount: "2.50" }])).toBe(
    "Happy hour−$2.50",
  );
});

it("says what is off in all, then the names", () => {
  expect(rows("4.00")).toBe("Discount−$4.00");
  expect(
    rows("7.00", [
      { name: "Happy hour", amount: "2.50" },
      { name: "Free cola", amount: "2.00" },
    ]),
  ).toBe("Discount−$7.00Happy hour$2.50Free cola$2.00");
});
