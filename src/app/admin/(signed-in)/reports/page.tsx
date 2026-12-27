import type { Metadata } from "next";
import { Suspense } from "react";
import { Reports } from "@/admin/reports/reports";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage() {
  return (
    <Suspense fallback={null}>
      <Reports />
    </Suspense>
  );
}
