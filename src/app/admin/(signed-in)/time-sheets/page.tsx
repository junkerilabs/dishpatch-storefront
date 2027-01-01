import type { Metadata } from "next";
import { Suspense } from "react";
import { TimeSheets } from "@/admin/time-sheets/time-sheets";

export const metadata: Metadata = { title: "Time sheets" };

export default function TimeSheetsPage() {
  return (
    <Suspense fallback={null}>
      <TimeSheets />
    </Suspense>
  );
}
