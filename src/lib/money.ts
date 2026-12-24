import type { Money } from "@/api/generated/model";

/** Formats the server's decimal string as it is, with no arithmetic. */
export function formatMoney({ amount, currency }: Money) {
  if (!amount || !currency) return "";
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(
    amount as Intl.StringNumericLiteral,
  );
}
