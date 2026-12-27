import type { Metadata } from "next";
import { Suspense } from "react";
import { Payments } from "@/admin/payments/payments";

export const metadata: Metadata = { title: "Payments" };

export default function PaymentsPage() {
  return (
    <Suspense fallback={null}>
      <Payments />
    </Suspense>
  );
}
