import type { OrderItem } from "@/api/generated/model";
import { formatMoney } from "./money";

const words = {
  FREE: "Free",
  PERCENT: "off",
  PRICE: "Special price",
  AMOUNT: "Discount",
} as const;

/**
 * What staff took off one dish of an order, in the words of its receipt, such
 * as "Free (1 of 2)", and the amount. What came off it by itself has its name.
 */
export function lineOff(
  { discount, automaticDiscount, quantity = 1 }: OrderItem,
  currency: string | undefined,
) {
  if (!discount && automaticDiscount?.name)
    return {
      text: automaticDiscount.name,
      amount: formatMoney({
        amount: `-${automaticDiscount.amount}`,
        currency,
      }),
    };
  if (!discount) return undefined;
  const { kind = "AMOUNT", value, units = quantity, amount } = discount;
  const text =
    kind === "PERCENT" ? `${Number(value)}% ${words[kind]}` : words[kind];
  return {
    text:
      kind !== "AMOUNT" && units < quantity
        ? `${text} (${units} of ${quantity})`
        : text,
    amount: formatMoney({ amount: `-${amount}`, currency }),
  };
}
