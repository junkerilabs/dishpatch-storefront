import type { Metadata } from "next";
import { Suspense } from "react";
import { PayoutPage } from "@/admin/payments/payout-page";

export const metadata: Metadata = { title: "Payout" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PayoutPage />
    </Suspense>
  );
}
