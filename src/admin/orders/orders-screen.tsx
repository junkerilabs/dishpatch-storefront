"use client";

import { useListParams } from "../use-list-params";
import { LiveOrders } from "./live-orders";
import { PastOrders } from "./past-orders";

export function OrdersScreen() {
  const { params } = useListParams({ filters: ["view"] });
  return params.filters.view === "past" ? <PastOrders /> : <LiveOrders />;
}
