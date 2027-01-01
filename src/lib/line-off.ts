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
 * as "Free (1 of 2)", and the amount.
 */
export function lineOff(
  { discount, quantity = 1 }: OrderItem,
  currency: string | undefined,
) {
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
