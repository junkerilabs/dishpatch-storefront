"use client";

import { ReceiptTextIcon } from "lucide-react";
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
import { everyOrder, fullPage } from "../every-page";
import { adminHref, useScreenLocation } from "../locations";
import { openStatuses, sortOpen } from "../orders/order-rules";
import { atLeast } from "../permissions";
import { Moved } from "../reports/moved";
import { percentChange, rangeOf, todayIn } from "../reports/reports-rules";
import { useListParams } from "../use-list-params";
import {
  busyHours,
  comparedWith,
  fulfillmentName,
  hourName,
  minutesChange,
  type Period,
  periodNames,
  periods,
  withOrders,
} from "./dashboard-rules";
import { NeedsYou } from "./needs-you";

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
  const { locationId, location, locations, timeZone, ready } =
    useScreenLocation();
  const range = rangeOf(
    period === "today" ? 1 : Number(period),
    todayIn(timeZone),
  );

  const report = useGetSalesReport(
    { ...range, locationId },
    { query: { enabled: ready, placeholderData: (previous) => previous } },
  );
  const openOrders = {
    statuses: [...openStatuses],
    locationId,
    size: fullPage,
  };
  const open = useListOrders(openOrders, {
    query: {
      ...everyOrder(openOrders),
      enabled: ready,
      refetchInterval: 15_000,
    },
  });
  const orders = open.data && sortOpen(open.data.data.orders ?? []);
  const data = report.data?.data;
  const currencies = withOrders(data?.currencies);
  const compared = comparedWith(period, data?.previousFrom);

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

      {ready ? (
        <NeedsYou
          orders={orders ?? []}
          places={location ? [location] : locations}
          kept={kept}
        />
      ) : null}
      {orders ? (
        <Card
          aria-label="Open orders"
          className="flex items-center gap-3 px-4 py-2"
        >
          <ReceiptTextIcon aria-hidden="true" className="size-5" />
          <b className="flex-1">
            {orders.length === 0
              ? "No open orders"
              : `${orders.length} open ${orders.length === 1 ? "order" : "orders"}`}
          </b>
          <Link className={linkClass} href={adminHref("/orders", kept)}>
            See orders
          </Link>
        </Card>
      ) : null}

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
  const from = (value: string | number | undefined) =>
    value === undefined || value === "" ? undefined : `from ${value}`;
  const minutes = totals?.averageMinutesToReady;
  const minutesBefore = previous?.averageMinutesToReady;
  const stats: Stat[] = [
    {
      label: "Sales",
      value: money(totals?.sales),
      note: (
        <Moved
          change={percentChange(totals?.sales, previous?.sales)}
          against={from(money(previous?.sales))}
        />
      ),
    },
    {
      label: "Orders",
      value: totals?.orders ?? 0,
      note: (
        <Moved
          change={percentChange(totals?.orders, previous?.orders)}
          against={from(previous?.orders)}
        />
      ),
    },
    {
      label: "Average order",
      value: money(totals?.averageOrder),
      note: (
        <Moved
          change={percentChange(totals?.averageOrder, previous?.averageOrder)}
          against={from(money(previous?.averageOrder))}
        />
      ),
    },
    ...(minutes !== undefined
      ? [
          {
            label: "Ready in",
            value: `${Math.round(minutes)} min`,
            note: (
              <Moved
                lessIsBetter
                change={minutesChange(minutes, minutesBefore)}
                against={from(
                  minutesBefore && `${Math.round(minutesBefore)} min`,
                )}
              />
            ),
          },
        ]
      : []),
  ];
  const guests = [
    {
      who: "Came back",
      now: totals?.returningGuestOrders,
      before: previous?.returningGuestOrders,
      noun: "order",
    },
    {
      who: "New",
      now: totals?.newGuests,
      before: previous?.newGuests,
      noun: "guest",
    },
  ].filter((row) => row.now !== undefined);
  const counted = (count: number | undefined, noun: string) =>
    count === undefined ? "" : `${count} ${count === 1 ? noun : `${noun}s`}`;
  const hours = busyHours(report.byHour);
  const name = named ? ` in ${currency}` : "";

  return (
    <section aria-label={`Sales${name || ""}`} className="grid gap-4">
      {named && (
        <h2 className="font-heading text-lg font-extrabold">{currency}</h2>
      )}
      <StatBand pairs stats={stats} label={`${periodNames[period]}${name}`} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {hours.length > 0 && (
          <Card aria-labelledby={`dash-hours-${currency}`} className="min-w-0">
            <CardHead id={`dash-hours-${currency}`} title="Sales by hour" />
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
                      <th scope="col" className="num">
                        Orders
                      </th>
                      <th scope="col" className="num">
                        Sales
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {hours.map((hour) => (
                      <tr key={hour.hour}>
                        <th scope="row">{hourName(hour.hour)}</th>
                        <td className="num">{hour.orders ?? 0}</td>
                        <td className="num">{money(hour.sales)}</td>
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
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col" className="num">
                    Sold
                  </th>
                  <th scope="col" className="num">
                    Sales
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.topByQuantity?.slice(0, 5).map((item) => (
                  <tr key={item.menuItemId ?? item.name}>
                    <th scope="row">{item.name}</th>
                    <td className="num">{item.sold}</td>
                    <td className="num">{money(item.foodSales)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}

        {(report.byFulfillment?.length ?? 0) > 0 && (
          <Card aria-labelledby={`dash-how-${currency}`} className="min-w-0">
            <CardHead id={`dash-how-${currency}`} title="Pickup and delivery" />
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col">How</th>
                  <th scope="col" className="num">
                    Orders
                  </th>
                  <th scope="col" className="num">
                    Sales
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.byFulfillment?.map((row) => (
                  <tr key={row.fulfillment}>
                    <th scope="row">{fulfillmentName(row.fulfillment)}</th>
                    <td className="num">{row.orders ?? 0}</td>
                    <td className="num">{money(row.sales)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}

        {guests.length > 0 && (
          <Card aria-labelledby={`dash-guests-${currency}`} className="min-w-0">
            <CardHead id={`dash-guests-${currency}`} title="Guests" />
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col">Who</th>
                  <th scope="col" className="num">
                    Now
                  </th>
                  <th scope="col" className="num">
                    Before
                  </th>
                </tr>
              </thead>
              <tbody>
                {guests.map(({ who, now, before, noun }) => (
                  <tr key={who}>
                    <th scope="row">{who}</th>
                    <td className="num">{counted(now, noun)}</td>
                    <td className="num">{counted(before, noun)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>
    </section>
  );
}
