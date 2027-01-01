import type { Metadata } from "next";
import { Idea } from "@/admin/ideas/idea";
import { IdeaOrders } from "@/admin/ideas/orders";
import { LiveOrders } from "@/admin/orders/live-orders";

export const metadata: Metadata = { title: "Orders" };

export default function OrdersPage() {
  return <Idea idea={<IdeaOrders />} now={<LiveOrders />} />;
}
