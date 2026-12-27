import type { Metadata } from "next";
import { Suspense } from "react";
import { CustomersScreen } from "@/admin/customers/customers-screen";

export const metadata: Metadata = { title: "Customers" };

export default function CustomersPage() {
  return (
    <Suspense fallback={null}>
      <CustomersScreen />
    </Suspense>
  );
}
