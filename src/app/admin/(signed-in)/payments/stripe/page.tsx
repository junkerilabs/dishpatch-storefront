import type { Metadata } from "next";
import { Suspense } from "react";
import { StripeReturnPage } from "@/admin/payments/stripe-return-page";

// No "no-referrer" here: the way back out to Stripe is a form sent to the
// pass-through, which must see this site in the browser's Origin header.
// Stripe's answer is taken out of the address as soon as it is used.
export const metadata: Metadata = { title: "Stripe set-up" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <StripeReturnPage />
    </Suspense>
  );
}
