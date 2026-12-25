"use client";

import { PageHeader, PageMain } from "@/components/admin/page-header";
import { OrdersChart } from "./orders-chart";

// The chart from the stack proof, inside the shell, until the dashboard of
// the boards replaces it.

export function DashboardProof() {
  return (
    <PageMain>
      <PageHeader title="Dashboard" />
      <OrdersChart />
    </PageMain>
  );
}
