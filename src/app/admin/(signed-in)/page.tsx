import type { Metadata } from "next";
import { Suspense } from "react";
import { Dashboard } from "@/admin/dashboard/dashboard";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <Suspense fallback={null}>
      <Dashboard />
    </Suspense>
  );
}
