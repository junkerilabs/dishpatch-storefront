import type { Metadata } from "next";
import { OrdersProof } from "@/admin/admin-app";

export const metadata: Metadata = { title: "Orders" };

export default function OrdersPage() {
  return <OrdersProof />;
}
