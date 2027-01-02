"use client";

import { useEffect, useState } from "react";
import { getGiftCardPurchase } from "@/api/generated/endpoints/gift-card-shop-controller/gift-card-shop-controller";
import type { GiftCardPurchaseStatus } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { formatMoney } from "@/lib/money";
import { phaseOf } from "@/storefront/ordering/payment-rules";

/** How often a payment that the bank is still working on is asked about. */
export const purchasePollMs = 3000;

/** Says how a purchase stands, until it is paid or can't be any more. */
export function GiftCardBought({
  purchase,
  phone,
  again,
}: {
  purchase: string;
  phone?: string;
  /** Starts another card. Nothing where none is sold. */
  again?: () => void;
}) {
  const [now, setNow] = useState<GiftCardPurchaseStatus>();
  const [unknown, setUnknown] = useState(false);
  const phase = now && phaseOf(now.status);
  const over = unknown || (phase !== undefined && phase !== "processing");

  useEffect(() => {
    if (over) return;
    let gone = false;
    const ask = () =>
      getGiftCardPurchase(purchase).then(
        ({ data }) => !gone && setNow(data),
        (error) => {
          // Without an answer it is asked again: the payment may be there.
          if (!gone && error instanceof ApiProblem && error.status === 404)
            setUnknown(true);
        },
      );
    void ask();
    const timer = setInterval(() => void ask(), purchasePollMs);
    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, [purchase, over]);

  const paid = phase === "paid";
  return (
    <section
      aria-label="Your gift card"
      className="grid justify-items-start gap-3"
    >
      <h2 className="sf-h m-0 text-[26px]">
        {paid
          ? "Thank you"
          : over
            ? "Payment not completed"
            : "Checking your payment…"}
      </h2>
      <p role="status" className="m-0">
        {paid
          ? `The ${formatMoney(now ?? {})} gift card is on its way to ${now?.sentTo}. Your receipt is on its way too.`
          : over
            ? "Nothing was charged. You can try again."
            : "You don't need to pay again. This page updates automatically."}
      </p>
      {paid && (
        <p className="m-0 text-[14px] text-quiet">
          Nothing after a few minutes? Check the spam folder, or call{" "}
          {phone || "the restaurant"} to have it sent again.
        </p>
      )}
      {over && again && (
        <button
          type="button"
          className="sf-btn sf-btn-o cursor-pointer"
          onClick={again}
        >
          {paid ? "Buy another gift card" : "Try again"}
        </button>
      )}
    </section>
  );
}
