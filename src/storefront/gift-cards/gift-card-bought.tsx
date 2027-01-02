"use client";

import { useEffect, useState } from "react";
import { getGiftCardPurchase } from "@/api/generated/endpoints/gift-card-shop-controller/gift-card-shop-controller";
import type { GiftCardPurchaseStatus } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { formatMoney } from "@/lib/money";
import { giftCardPaid } from "./gift-card-rules";

/** How long to wait before a payment that is not settled is asked about again. */
export const purchasePollMs = 3000;
/** How long it is asked about before the page says that it can't tell yet. */
export const purchasePatienceMs = 2 * 60 * 1000;

/**
 * Says how a purchase stands. That nothing was charged is said only when the
 * backend's answer means it: until then the money may still be taken, and a
 * second purchase would be a second charge.
 */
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
  const [stopped, setStopped] = useState<"unknown" | "waited">();
  const paid = giftCardPaid(now?.status);
  const stands =
    paid === undefined ? (stopped ?? "checking") : paid ? "paid" : "unpaid";

  useEffect(() => {
    if (stands !== "checking") return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const since = Date.now();
    // Each question waits for the last one's answer.
    const ask = async () => {
      try {
        const { data } = await getGiftCardPurchase(purchase);
        if (!gone) setNow(data);
      } catch (error) {
        // Without an answer it is asked again: the payment may be there.
        if (!gone && error instanceof ApiProblem && error.status === 404)
          setStopped("unknown");
      }
      if (gone) return;
      if (Date.now() - since >= purchasePatienceMs) setStopped("waited");
      else timer = setTimeout(ask, purchasePollMs);
    };
    void ask();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [purchase, stands]);

  const restaurant = phone || "the restaurant";
  const { title, text } = {
    checking: {
      title: "One moment, we're checking your payment",
      text: "You don't need to pay again. This page updates by itself.",
    },
    waited: {
      title: "We can't tell yet if your payment went through",
      text: `Please don't pay again. If it did, the card and your receipt come by email. You can check again here, or call ${restaurant}.`,
    },
    unknown: {
      title: "We can't find this purchase",
      text: `If you paid for a card, look for the receipt in your email, or call ${restaurant} before you pay again.`,
    },
    paid: {
      title: "Thank you",
      text: `The ${formatMoney(now ?? {})} gift card is on its way to ${now?.sentTo}. Your receipt comes by email too.`,
    },
    unpaid: {
      title: "This card is not paid",
      text: "Nothing was charged, and no card was made. You can try again.",
    },
  }[stands];
  const press =
    stands === "waited"
      ? { label: "Check again", go: () => setStopped(undefined) }
      : stands !== "checking" && again
        ? {
            label: {
              paid: "Buy another one",
              unpaid: "Try again",
              unknown: "Buy a gift card",
            }[stands],
            go: again,
          }
        : undefined;
  return (
    <section
      aria-label="Your gift card"
      className="grid justify-items-start gap-3"
    >
      <h2 className="sf-h m-0 text-[26px]">{title}</h2>
      <p role="status" className="m-0">
        {text}
      </p>
      {stands === "paid" && (
        <p className="m-0 text-[14px] text-quiet">
          Nothing there in a few minutes? Look in the spam folder, or call{" "}
          {restaurant}: they can send it again.
        </p>
      )}
      {press && (
        <button
          type="button"
          className="sf-btn sf-btn-o cursor-pointer"
          onClick={press.go}
        >
          {press.label}
        </button>
      )}
    </section>
  );
}
