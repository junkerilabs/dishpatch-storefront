"use client";

import { useEffect, useRef, useState } from "react";
import { checkCart } from "@/api/generated/endpoints/cart-controller/cart-controller";
import type {
  CartCheckResponse,
  CartLineResponse,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import type { CartLine } from "./cart-store";

/** How long the guest must stop changing the cart before the server is asked. */
export const settleMs = 400;

export type CartCheck =
  | { status: "empty" }
  | { status: "asking"; last?: CartCheckResponse }
  | { status: "priced"; priced: CartCheckResponse }
  | { status: "refused"; problem: ApiProblem }
  | { status: "failed" };

/**
 * The lines as the backend takes them. A cart is priced as a pickup: a line's
 * price is the same either way, and delivery's fee comes with the quote.
 */
export const checkBody = (
  lines: CartLine[],
  fulfillment: "PICKUP" | "DELIVERY" = "PICKUP",
) => ({
  fulfillment,
  lines: lines.map((line) => ({
    itemId: line.itemId,
    choiceIds: line.choiceIds,
    quantity: line.quantity,
    ...(line.note ? { specialInstructions: line.note } : {}),
  })),
});

/**
 * The server's lines where each is the cart's line in the same place. While
 * a changed cart is being priced, an older answer names other dishes.
 */
export const linesOf = (
  priced: CartLineResponse[] | undefined,
  lines: CartLine[],
) =>
  priced?.length === lines.length &&
  lines.every((line, index) => priced[index]?.itemId === line.itemId)
    ? priced
    : undefined;

/**
 * The server's prices for the cart. Quick changes send one request, once the
 * guest stops, and an older answer never replaces a newer one. The page adds
 * nothing up itself.
 */
export function useCartCheck(
  locationId: string | undefined,
  lines: CartLine[],
): CartCheck {
  const [check, setCheck] = useState<CartCheck>({ status: "empty" });
  const latest = useRef(0);
  const body = JSON.stringify(checkBody(lines));
  const count = lines.length;

  useEffect(() => {
    const turn = ++latest.current;
    if (!locationId || count === 0) {
      setCheck({ status: "empty" });
      return;
    }
    setCheck((before) => ({
      status: "asking",
      last:
        before.status === "priced"
          ? before.priced
          : before.status === "asking"
            ? before.last
            : undefined,
    }));
    const wait = setTimeout(async () => {
      try {
        const answer = await checkCart(locationId, JSON.parse(body));
        if (turn === latest.current)
          setCheck({ status: "priced", priced: answer.data });
      } catch (error) {
        if (turn !== latest.current) return;
        setCheck(
          error instanceof ApiProblem && error.status < 500 && error.code
            ? { status: "refused", problem: error }
            : { status: "failed" },
        );
      }
    }, settleMs);
    return () => clearTimeout(wait);
  }, [locationId, body, count]);

  return check;
}
