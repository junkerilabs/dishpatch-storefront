import type { Metadata } from "next";
import { LiveOrders } from "@/admin/orders/live-orders";

export const metadata: Metadata = { title: "Orders" };

export default function OrdersPage() {
  return <LiveOrders />;
}
