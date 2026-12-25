"use client";

import { PageHeader, PageMain } from "@/components/admin/page-header";
import { OrdersChart } from "./orders-chart";
import { OrdersTable } from "./orders-table";

// The two screens from the stack proof, inside the shell. The dashboard and
// the orders screens of the boards replace them.

export function DashboardProof() {
  return (
    <PageMain>
      <PageHeader title="Dashboard" />
      <OrdersChart />
    </PageMain>
  );
}

export function OrdersProof() {
  return (
    <PageMain>
      <PageHeader title="Orders" />
      <OrdersTable />
    </PageMain>
  );
}
