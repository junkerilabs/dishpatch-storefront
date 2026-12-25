"use client";

import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import { useGetOrderAnalytics } from "@/api/generated/endpoints/order-analytics-controller/order-analytics-controller";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";

const config = {
  orders: { label: "Orders", color: "var(--chart-1)" },
} satisfies ChartConfig;

export function OrdersChart() {
  const analytics = useGetOrderAnalytics();

  return (
    <figure className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <figcaption>Orders a day</figcaption>
      <ChartContainer config={config} className="aspect-auto h-60 w-full">
        <BarChart data={analytics.data?.data.days} accessibilityLayer>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="date" />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Bar dataKey="orders" fill="var(--color-orders)" />
        </BarChart>
      </ChartContainer>
    </figure>
  );
}
