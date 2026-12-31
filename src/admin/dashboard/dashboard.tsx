"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import { useListOrders } from "@/api/generated/endpoints/order-controller/order-controller";
import { useGetSalesReport } from "@/api/generated/endpoints/sales-report-controller/sales-report-controller";
import type { SalesCurrencyResponse } from "@/api/generated/model";
import { useSession } from "@/api/session";
import { linkClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Segmented } from "@/components/admin/segmented";
import { type Stat, StatBand } from "@/components/admin/stat-band";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { formatMoney } from "@/lib/money";
import { adminHref, useScreenLocation } from "../locations";
import { openStatuses, sortOpen } from "../orders/order-rules";
import { atLeast } from "../permissions";
import { rangeOf, todayIn } from "../reports/reports-rules";
import { useListParams } from "../use-list-params";
import {
  busyHours,
  comparedWith,
  fulfillmentName,
  hourName,
  type Period,
  periodNames,
  periods,
  withOrders,
} from "./dashboard-rules";

const chart = {
  sales: { label: "Sales", color: "var(--chart-1)" },
} satisfies ChartConfig;
const tableClass = "dp-table w-full text-sm";

/**
 * How the period is going. Every number is the backend's own: the page adds
 * nothing up, shows each currency apart, and leaves out what it cannot fill.
 */
export function Dashboard() {
  const session = useSession();
  const owner = atLeast(
    session.status === "signedIn" ? session.profile : undefined,
    "OWNER",
  );
  const { params, go } = useListParams({ filters: ["period"] });
  const period: Period = periods.includes(params.filters.period as Period)
    ? (params.filters.period as Period)
    : "today";
  const kept = params.filters.location;
  const { locationId, timeZone, ready } = useScreenLocation();
  const range = rangeOf(
    period === "today" ? 1 : Number(period),
    todayIn(timeZone),
  );

  const report = useGetSalesReport(
    { ...range, locationId },
    { query: { enabled: ready, placeholderData: (previous) => previous } },
  );
  const open = useListOrders(
    { statuses: [...openStatuses], locationId, size: 100 },
    { query: { enabled: ready, refetchInterval: 15_000 } },
  );
  const openCount = open.data
    ? sortOpen(open.data.data.orders ?? []).length
    : undefined;
  const data = report.data?.data;
  const currencies = withOrders(data?.currencies);
  const compared = comparedWith(period, data?.previousFrom, data?.previousTo);

  return (
    <PageMain>
      <PageHeader title="Dashboard" sub={compared}>
        <Segmented
          label="Period"
          value={period}
          options={periods.map((value) => ({
            value,
            label: periodNames[value],
          }))}
          onChange={(next) =>
            go({ filters: { period: next === "today" ? "" : next } })
          }
        />
      </PageHeader>

      {openCount !== undefined && (
        <Card aria-labelledby="dash-live">
          <CardHead
            id="dash-live"
            title="Live orders"
            sub={
              openCount === 0
                ? "No open orders right now"
                : `${openCount} open ${openCount === 1 ? "order" : "orders"} right now`
            }
          >
            <Link className={linkClass} href={adminHref("/orders", kept)}>
              Open the orders list
            </Link>
          </CardHead>
        </Card>
      )}

      {report.isError && !data ? (
        <ProblemNotice error={report.error} onRetry={() => report.refetch()} />
      ) : !data ? (
        <p className="text-mut" aria-busy>
          Loading the numbers…
        </p>
      ) : currencies.length === 0 ? (
        <Notice tone="info" quiet title="No orders in this period yet">
          <p>
            When orders come in, sales, best sellers and busy hours show here.
            To get ready for the first one:
          </p>
          <ul className="mt-2 grid gap-1">
            <li>
              <Link className={linkClass} href={adminHref("/menu", kept)}>
                Check your menu
              </Link>
            </li>
            <li>
              <Link className={linkClass} href={adminHref("/payments", kept)}>
                Set up card payments
              </Link>
            </li>
            {owner ? (
              <li>
                <Link
                  className={linkClass}
                  href={`${adminHref("/settings", kept)}${kept ? "&" : "?"}tab=fees`}
                >
                  Set your sales tax rate
                </Link>
              </li>
            ) : null}
            <li>
              <Link className={linkClass} href={adminHref("/website", kept)}>
                Finish your website
              </Link>
            </li>
          </ul>
        </Notice>
      ) : (
        currencies.map((one) => (
          <CurrencyReport
            key={one.currency}
            report={one}
            period={period}
            // Two currencies are shown apart, each under its own name.
            named={currencies.length > 1}
          />
        ))
      )}
    </PageMain>
  );
}

function CurrencyReport({
  report,
  period,
  named,
}: {
  report: SalesCurrencyResponse;
  period: Period;
  named: boolean;
}) {
  const { currency, totals, previous } = report;
  const money = (amount: string | undefined) =>
    formatMoney({ amount, currency });
  const before = (value: string | number | undefined) =>
    value === undefined || value === "" ? undefined : `Before: ${value}`;
  const stats: Stat[] = [
    {
      label: "Sales",
      value: money(totals?.sales),
      note: before(money(previous?.sales)),
    },
    {
      label: "Orders",
      value: totals?.orders ?? 0,
      note: before(previous?.orders),
    },
    {
      label: "Average order",
      value: money(totals?.averageOrder),
      note: before(money(previous?.averageOrder)),
    },
    ...(totals?.newGuests !== undefined
      ? [
          {
            label: "New guests",
            value: totals.newGuests,
            note:
              totals.returningGuestOrders !== undefined
                ? `${totals.returningGuestOrders} ${totals.returningGuestOrders === 1 ? "order" : "orders"} from returning guests`
                : undefined,
          },
        ]
      : []),
    ...(totals?.averageMinutesToReady !== undefined
      ? [
          {
            label: "Minutes until ready",
            value: Math.round(totals.averageMinutesToReady),
            note: "On average, from placed to ready",
          },
        ]
      : []),
  ];
  const hours = busyHours(report.byHour);
  const name = named ? ` in ${currency}` : "";

  return (
    <section aria-label={`Sales${name || ""}`} className="grid gap-4">
      {named && (
        <h2 className="font-heading text-lg font-extrabold">{currency}</h2>
      )}
      <StatBand stats={stats} label={`${periodNames[period]}${name}`} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {hours.length > 0 && (
          <Card aria-labelledby={`dash-hours-${currency}`} className="min-w-0">
            <CardHead
              id={`dash-hours-${currency}`}
              title="Sales by hour"
              sub="By the hour the order was placed"
            />
            <div className="grid grid-cols-[minmax(0,1fr)] px-4 pb-4">
              {/* A picture of the table below: screen readers and the
                  keyboard go to the table instead. */}
              <div aria-hidden inert className="grid grid-cols-[minmax(0,1fr)]">
                <ChartContainer
                  config={chart}
                  className="aspect-auto h-56 w-full"
                >
                  <BarChart
                    // The bars' heights only: the amounts in the table below
                    // are the backend's, as sent.
                    data={hours.map((hour) => ({
                      hour: hourName(hour.hour),
                      sales: Number(hour.sales ?? 0),
                    }))}
                  >
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="hour" tickLine={false} axisLine={false} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="sales" fill="var(--color-sales)" radius={3} />
                  </BarChart>
                </ChartContainer>
              </div>
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer font-semibold">
                  Read as a table
                </summary>
                <table className={tableClass}>
                  <caption className="sr-only">Sales by hour</caption>
                  <thead>
                    <tr>
                      <th scope="col">Hour</th>
                      <th scope="col">Orders</th>
                      <th scope="col">Sales</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hours.map((hour) => (
                      <tr key={hour.hour}>
                        <th scope="row">{hourName(hour.hour)}</th>
                        <td>{hour.orders ?? 0}</td>
                        <td>{money(hour.sales)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </div>
          </Card>
        )}

        {(report.topByQuantity?.length ?? 0) > 0 && (
          <Card aria-labelledby={`dash-best-${currency}`} className="min-w-0">
            <CardHead id={`dash-best-${currency}`} title="Best sellers" />
            <div className="px-4 pb-4">
              <table className={tableClass}>
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col">Sold</th>
                    <th scope="col">Sales</th>
                  </tr>
                </thead>
                <tbody>
                  {report.topByQuantity?.slice(0, 5).map((item) => (
                    <tr key={item.menuItemId ?? item.name}>
                      <th scope="row">{item.name}</th>
                      <td>{item.sold}</td>
                      <td>{money(item.foodSales)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        {(report.byFulfillment?.length ?? 0) > 0 && (
          <Card aria-labelledby={`dash-how-${currency}`} className="min-w-0">
            <CardHead id={`dash-how-${currency}`} title="Pickup and delivery" />
            <div className="px-4 pb-4">
              <table className={tableClass}>
                <thead>
                  <tr>
                    <th scope="col">How</th>
                    <th scope="col">Orders</th>
                    <th scope="col">Sales</th>
                  </tr>
                </thead>
                <tbody>
                  {report.byFulfillment?.map((row) => (
                    <tr key={row.fulfillment}>
                      <th scope="row">{fulfillmentName(row.fulfillment)}</th>
                      <td>{row.orders ?? 0}</td>
                      <td>{money(row.sales)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </section>
  );
}
