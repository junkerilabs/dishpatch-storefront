import type { Metadata } from "next";
import { OrdersScreen } from "@/admin/orders/orders-screen";

export const metadata: Metadata = { title: "Orders" };

export default function OrdersPage() {
  return <OrdersScreen />;
}
