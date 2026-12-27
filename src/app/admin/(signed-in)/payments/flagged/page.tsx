import type { Metadata } from "next";
import { Suspense } from "react";
import { FlaggedPage } from "@/admin/payments/flagged-page";

export const metadata: Metadata = { title: "Flagged payments" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <FlaggedPage />
    </Suspense>
  );
}
