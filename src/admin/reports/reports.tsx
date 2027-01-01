"use client";

import { ArrowDown, ArrowUp, Download } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { useGetOrderAnalytics } from "@/api/generated/endpoints/order-analytics-controller/order-analytics-controller";
import { useGetSalesReport } from "@/api/generated/endpoints/sales-report-controller/sales-report-controller";
import type {
  OrderDayResponse,
  SalesCurrencyResponse,
} from "@/api/generated/model";
import { Button, linkClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Field, Input } from "@/components/admin/field";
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
import {
  fulfillmentName,
  hourName,
  withOrders,
} from "../dashboard/dashboard-rules";
import { adminHref, useScreenLocation } from "../locations";
import { useListParams } from "../use-list-params";
import {
  AVERAGE_MEANS,
  beforeWords,
  type Change,
  channelName,
  customProblem,
  dayWords,
  FOOD_MEANS,
  FOOD_WORDS,
  heatLevel,
  heatOf,
  MOST_DAYS,
  moneyChange,
  moreExempt,
  type Period,
  percentChange,
  periodNames,
  periods,
  pointsChange,
  type Range,
  rangeOf,
  rangeRefused,
  rangeWords,
  regulars,
  reportCsv,
  SALES_MEANS,
  SALES_WORDS,
  salesPerDay,
  serviceTaxWords,
  share,
  staffDiscounts,
  TAX_MEANS,
  TAX_WORDS,
  taxExemptOrders,
  tillTakings,
  todayIn,
  waysToPay,
  weekdayLongName,
  weekdayName,
} from "./reports-rules";

const chart = {
  sales: { label: "Food and drink", color: "var(--chart-1)" },
} satisfies ChartConfig;
const tableClass = "dp-table w-full text-sm";
// A row's name reads as text, not as a small column heading.
const rowHead =
  "text-ink text-sm font-bold tracking-normal whitespace-normal normal-case";
// The board's five blues, lightest to darkest, after an empty cell.
const heat = ["#f1efe9", "#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#1b64be"];

/**
 * For a box that may scroll: the keyboard can reach it and it has a name.
 * A group, not a landmark, since a page has several.
 */
const scrolls = (label: string) => ({
  role: "group" as const,
  "aria-label": `${label}: may scroll`,
  tabIndex: 0,
});

/** How a total moved against the period before: an arrow, by how much, and against what. */
function Moved({ change, against }: { change?: Change; against?: string }) {
  if (!change || !against) return null;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-0.5 font-bold ${
          change.direction === "up"
            ? "text-oktx"
            : change.direction === "down"
              ? "text-badtx"
              : ""
        }`}
      >
        {change.direction === "up" ? (
          <ArrowUp aria-hidden className="size-3.5" />
        ) : change.direction === "down" ? (
          <ArrowDown aria-hidden className="size-3.5" />
        ) : null}
        {change.direction === "same" ? "No change" : change.text}
        {change.direction === "same" ? null : (
          <span className="sr-only"> {change.direction}</span>
        )}
      </span>
      <span className="text-mut">{against}</span>
    </span>
  );
}

/** A card's switch between its picture and the same numbers as a table. */
function AsTable({
  on,
  onChange,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      className={linkClass}
      aria-pressed={on}
      onClick={() => onChange(!on)}
    >
      {on ? "View as chart" : "View as table"}
    </button>
  );
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(
    // The mark at the start lets a spreadsheet read the file as UTF-8.
    new Blob([`\uFEFF${text}`], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * How a period went. Every number is the backend's: the page works out only
 * the change between the server's two totals and shares of the server's
 * counts, shows each currency apart, and leaves out what it was not sent.
 */
export function Reports() {
  const { params, go } = useListParams({ filters: ["period", "from", "to"] });
  const { locationId, location, timeZone, all, ready } = useScreenLocation();
  const period: Period = periods.includes(params.filters.period as Period)
    ? (params.filters.period as Period)
    : "30";
  const today = todayIn(timeZone);
  const asked = { from: params.filters.from, to: params.filters.to };
  const [draft, setDraft] = useState(asked);
  const [draftProblem, setDraftProblem] = useState<string>();

  const problem =
    period === "custom"
      ? customProblem(asked.from, asked.to, today)
      : undefined;
  const range: Range | undefined =
    period !== "custom"
      ? rangeOf(Number(period), today)
      : problem
        ? undefined
        : { from: asked.from as string, to: asked.to as string };

  const enabled = ready && Boolean(range);
  const query = { ...range, locationId };
  const keep = { enabled, placeholderData: <T,>(previous: T) => previous };
  const report = useGetSalesReport(query, { query: keep });
  const perDay = useGetOrderAnalytics(query, { query: keep });
  const data = range ? report.data?.data : undefined;
  const days = range ? perDay.data?.data.days : undefined;
  const currencies = withOrders(data?.currencies);
  const where = location?.name ?? (all ? "all locations" : "");
  const sub = [rangeWords(range?.from, range?.to), where]
    .filter(Boolean)
    .join(" · ");

  function choose(next: Period) {
    if (next !== "custom")
      return go({
        filters: { period: next === "30" ? "" : next, from: "", to: "" },
      });
    // Custom starts from the days on screen, to be changed.
    const start = range ?? rangeOf(30, today);
    setDraft(start);
    setDraftProblem(undefined);
    go({ filters: { period: "custom", ...start } });
  }
  function show() {
    const found = customProblem(draft.from, draft.to, today);
    setDraftProblem(found);
    if (!found) go({ filters: { period: "custom", ...draft } });
  }

  return (
    <PageMain>
      <PageHeader title="Reports" sub={sub || undefined}>
        <Segmented
          label="Period"
          value={period}
          options={periods.map((value) => ({
            value,
            label: periodNames[value],
          }))}
          onChange={choose}
        />
        <Button
          disabled={!range || !data || currencies.length === 0}
          onClick={() =>
            range &&
            download(
              `report-${range.from}-to-${range.to}.csv`,
              reportCsv(range, where, currencies, days, timeZone),
            )
          }
        >
          <Download aria-hidden className="size-4" />
          Export CSV
        </Button>
      </PageHeader>

      {period === "custom" && (
        <Card aria-label="Custom period">
          <form
            className="flex flex-wrap items-end gap-3 p-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              show();
            }}
          >
            <Field label="First day">
              {(field) => (
                <Input
                  {...field}
                  type="date"
                  max={today}
                  value={draft.from ?? ""}
                  onChange={(event) =>
                    setDraft({ ...draft, from: event.target.value })
                  }
                />
              )}
            </Field>
            <Field label="Last day">
              {(field) => (
                <Input
                  {...field}
                  type="date"
                  max={today}
                  value={draft.to ?? ""}
                  onChange={(event) =>
                    setDraft({ ...draft, to: event.target.value })
                  }
                />
              )}
            </Field>
            <Button type="submit" variant="dark">
              Show
            </Button>
            <p
              className={`w-full text-sm ${draftProblem || problem ? "text-badtx font-semibold" : "text-mut"}`}
              role={draftProblem || problem ? "alert" : undefined}
            >
              {draftProblem ??
                problem ??
                `A period can be at most ${MOST_DAYS} days.`}
            </p>
          </form>
        </Card>
      )}

      {!range ? null : report.isError && !data ? (
        rangeRefused(report.error) ? (
          <Notice title="This period cannot be shown">
            <p>{rangeRefused(report.error)}</p>
          </Notice>
        ) : (
          <ProblemNotice
            error={report.error}
            onRetry={() => report.refetch()}
          />
        )
      ) : !data ? (
        <p className="text-mut" aria-busy>
          Loading the report…
        </p>
      ) : currencies.length === 0 ? (
        <Notice tone="info" quiet title="No orders in this period">
          <p>
            There is nothing to report for these days. Choose a longer period,
            or come back when orders have come in.
          </p>
        </Notice>
      ) : (
        currencies.map((one) => (
          <CurrencyReport
            key={one.currency}
            report={one}
            days={days}
            daysFailed={perDay.isError}
            range={range}
            against={beforeWords(period, data.previousFrom, data.previousTo)}
            named={currencies.length > 1}
            timeZone={timeZone}
            locationId={locationId}
          />
        ))
      )}
    </PageMain>
  );
}

function CurrencyReport({
  report,
  days,
  daysFailed,
  range,
  against,
  named,
  timeZone,
  locationId,
}: {
  report: SalesCurrencyResponse;
  days: OrderDayResponse[] | undefined;
  daysFailed: boolean;
  range: Range;
  against: string | undefined;
  /** Two currencies are shown apart, each under its own name. */
  named: boolean;
  timeZone: string | undefined;
  locationId: string | undefined;
}) {
  const { currency, totals, previous } = report;
  const [daysAsTable, setDaysAsTable] = useState(false);
  const [hoursAsTable, setHoursAsTable] = useState(false);
  const [howAsTable, setHowAsTable] = useState(false);
  const [best, setBest] = useState<"number" | "sales">("number");
  const money = (amount: string | undefined) =>
    formatMoney({ amount, currency });
  const name = named ? ` in ${currency}` : "";
  const id = (part: string) => `rep-${part}-${currency}`;

  const share1 = regulars(totals);
  const stats: Stat[] = [
    {
      label: "Sales",
      value: money(totals?.sales),
      note: (
        <>
          <span className="block">{SALES_MEANS}</span>
          <Moved
            change={percentChange(totals?.sales, previous?.sales)}
            against={against}
          />
        </>
      ),
    },
    {
      label: FOOD_WORDS,
      value: money(totals?.foodSales),
      note: (
        <>
          <span className="block">{FOOD_MEANS}</span>
          <Moved
            change={percentChange(totals?.foodSales, previous?.foodSales)}
            against={against}
          />
        </>
      ),
    },
    // Left out when the backend does not send it.
    ...(totals?.tax !== undefined
      ? [
          {
            label: TAX_WORDS,
            value: money(totals.tax),
            note: (
              <>
                <span className="block">{TAX_MEANS}</span>
                {serviceTaxWords(totals, money) ? (
                  <span className="block">
                    {serviceTaxWords(totals, money)}
                  </span>
                ) : null}
                {Number(totals.taxExemptSales ?? 0) > 0 ? (
                  <span className="block">
                    {`None on ${money(totals.taxExemptSales)} of food and drink for tax exempt buyers.`}
                  </span>
                ) : null}
                <Moved
                  change={percentChange(totals.tax, previous?.tax)}
                  against={against}
                />
              </>
            ),
          },
        ]
      : []),
    {
      label: "Orders",
      value: (totals?.orders ?? 0).toLocaleString("en-US"),
      note: (
        <Moved
          change={percentChange(totals?.orders, previous?.orders)}
          against={against}
        />
      ),
    },
    {
      label: "Average order",
      value: money(totals?.averageOrder),
      note: (
        <>
          <span className="block">{AVERAGE_MEANS}</span>
          <Moved
            change={moneyChange(
              totals?.averageOrder,
              previous?.averageOrder,
              currency,
            )}
            against={against}
          />
        </>
      ),
    },
    // Left out when the backend did not count returning guests.
    ...(share1 !== undefined
      ? [
          {
            label: "Orders from regulars",
            value: `${share1}%`,
            note: (
              <Moved
                change={pointsChange(share1, regulars(previous))}
                against={against}
              />
            ),
          },
        ]
      : []),
  ];

  const perDay = salesPerDay(days, currency, range);
  const heatmap = heatOf(report.byWeekdayAndHour, report.byWeekday);
  const sellers =
    (best === "number" ? report.topByQuantity : report.topBySales) ?? [];
  const hasSellers =
    (report.topByQuantity?.length ?? 0) + (report.topBySales?.length ?? 0) > 0;
  const how = report.byFulfillment ?? [];
  const howOrders = how.reduce((sum, row) => sum + (row.orders ?? 0), 0);
  const pay = waysToPay(report);
  const taken = tillTakings(report);
  const given = staffDiscounts(report);
  const exempt = taxExemptOrders(report, timeZone);
  const promo = share(totals?.promoCodeOrders, totals?.orders);
  const refundedShare =
    totals?.refunded !== undefined && Number(totals?.sales) > 0
      ? Math.round((Number(totals.refunded) / Number(totals.sales)) * 1000) / 10
      : undefined;

  return (
    <section aria-label={`Report${name}`} className="grid gap-4">
      {named && (
        <h2 className="font-heading text-lg font-extrabold">{currency}</h2>
      )}
      <StatBand stats={stats} label={`Totals${name}`} />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {days || daysFailed ? (
          <Card aria-labelledby={id("days")} className="min-w-0">
            <CardHead
              id={id("days")}
              title="Food and drink per day"
              sub={FOOD_MEANS}
            >
              {days ? (
                <AsTable on={daysAsTable} onChange={setDaysAsTable} />
              ) : null}
            </CardHead>
            <div className="grid grid-cols-[minmax(0,1fr)] px-4 pb-4">
              {!days ? (
                <p className="text-mut text-sm">
                  The days could not be loaded. The totals above are complete.
                </p>
              ) : daysAsTable ? (
                <div
                  className="max-h-80 overflow-auto"
                  {...scrolls("Food and drink per day")}
                >
                  <table className={tableClass}>
                    <caption className="sr-only">
                      Food and drink per day
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Day</th>
                        <th scope="col">Orders</th>
                        <th scope="col">{FOOD_WORDS}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {perDay.map((day) => (
                        <tr key={day.date}>
                          <th scope="row" className={rowHead}>
                            {dayWords(day.date)}
                          </th>
                          <td>{day.orders}</td>
                          <td>{money(day.foodSales)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                // A picture of the table: screen readers and the keyboard
                // use "View as table" instead.
                <div
                  aria-hidden
                  inert
                  className="grid grid-cols-[minmax(0,1fr)]"
                >
                  <ChartContainer
                    config={chart}
                    className="aspect-auto h-64 w-full"
                  >
                    <AreaChart
                      data={perDay.map((day) => ({
                        day: dayWords(day.date),
                        sales: Number(day.foodSales),
                      }))}
                    >
                      <CartesianGrid vertical={false} />
                      <XAxis
                        dataKey="day"
                        tickLine={false}
                        axisLine={false}
                        minTickGap={32}
                      />
                      <YAxis
                        width={56}
                        tickLine={false}
                        axisLine={false}
                        tickFormatter={(value: number) =>
                          new Intl.NumberFormat("en-US", {
                            style: "currency",
                            currency: currency ?? "USD",
                            notation: "compact",
                          }).format(value)
                        }
                      />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Area
                        dataKey="sales"
                        type="linear"
                        stroke="var(--color-sales)"
                        strokeWidth={2}
                        fill="var(--color-sales)"
                        fillOpacity={0.12}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ChartContainer>
                </div>
              )}
            </div>
          </Card>
        ) : null}

        {heatmap && (
          <Card aria-labelledby={id("hours")} className="min-w-0">
            <CardHead
              id={id("hours")}
              title="When orders come in"
              sub="Average orders per hour"
            >
              <AsTable on={hoursAsTable} onChange={setHoursAsTable} />
            </CardHead>
            <div className="px-4 pb-4">
              {hoursAsTable ? (
                <div className="grid gap-4">
                  <table className={tableClass}>
                    <caption className="sr-only">Orders by weekday</caption>
                    <thead>
                      <tr>
                        <th scope="col">Weekday</th>
                        <th scope="col">Days</th>
                        <th scope="col">Orders</th>
                        <th scope="col">{SALES_WORDS}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(report.byWeekday ?? []).map((day) => (
                        <tr key={day.weekday}>
                          <th scope="row" className={rowHead}>
                            {weekdayLongName(day.weekday)}
                          </th>
                          <td>{day.days ?? 0}</td>
                          <td>{day.orders ?? 0}</td>
                          <td>{money(day.sales)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <table className={tableClass}>
                    <caption className="sr-only">Orders by hour</caption>
                    <thead>
                      <tr>
                        <th scope="col">Hour</th>
                        <th scope="col">Orders</th>
                        <th scope="col">{SALES_WORDS}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(report.byHour ?? [])
                        .filter((hour) => (hour.orders ?? 0) > 0)
                        .map((hour) => (
                          <tr key={hour.hour}>
                            <th scope="row" className={rowHead}>
                              {hourName(hour.hour)}
                            </th>
                            <td>{hour.orders ?? 0}</td>
                            <td>{money(hour.sales)}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <>
                  <div
                    className="overflow-x-auto"
                    {...scrolls("When orders come in")}
                  >
                    <table className="w-full min-w-[300px] table-fixed border-separate border-spacing-0.5">
                      <caption className="sr-only">
                        Average orders per hour by day of the week
                      </caption>
                      <thead>
                        <tr>
                          <td className="w-11" />
                          {heatmap.hours.map((hour, index) => (
                            <th
                              key={hour}
                              scope="col"
                              className="pb-1 text-center text-xs font-medium"
                            >
                              <span className="sr-only">{hourName(hour)}</span>
                              <span aria-hidden>
                                {/* Every other label when the hours are many. */}
                                {heatmap.hours.length > 12 && index % 2
                                  ? ""
                                  : hourName(hour).replace(" ", "")}
                              </span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {heatmap.rows.map((row) => (
                          <tr key={row.weekday}>
                            <th
                              scope="row"
                              className="pr-2 text-left text-[13px] font-semibold"
                            >
                              <span aria-hidden>
                                {weekdayName(row.weekday)}
                              </span>
                              <span className="sr-only">
                                {weekdayLongName(row.weekday)}
                              </span>
                            </th>
                            {row.cells.map((value, index) => (
                              <td
                                key={heatmap.hours[index]}
                                title={`${weekdayName(row.weekday)} ${hourName(heatmap.hours[index])}: about ${value} ${value === 1 ? "order" : "orders"}`}
                                className="h-[26px] rounded"
                                style={{
                                  background:
                                    heat[heatLevel(value, heatmap.most)],
                                }}
                              >
                                <span className="sr-only">{value}</span>
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-mut mt-2 flex items-center gap-2 text-xs">
                    Fewer
                    <span aria-hidden className="flex gap-0.5">
                      {heat.map((color) => (
                        <i
                          key={color}
                          className="block size-3 rounded-sm"
                          style={{ background: color }}
                        />
                      ))}
                    </span>
                    More orders
                  </p>
                </>
              )}
            </div>
          </Card>
        )}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {(hasSellers || taken.length > 0 || given.length > 0) && (
          <div className="grid min-w-0 gap-4">
            {hasSellers && (
              <Card aria-labelledby={id("best")} className="min-w-0">
                <CardHead id={id("best")} title="Best sellers">
                  <Segmented
                    label="Best sellers by"
                    value={best}
                    options={[
                      { value: "number", label: "By number" },
                      { value: "sales", label: "By sales" },
                    ]}
                    onChange={setBest}
                  />
                </CardHead>
                <div
                  className="overflow-x-auto pb-2"
                  {...scrolls("Best sellers")}
                >
                  <table className={tableClass}>
                    <thead>
                      <tr>
                        <th scope="col">Item</th>
                        <th scope="col" className="text-right">
                          Sold
                        </th>
                        <th scope="col" className="text-right">
                          {FOOD_WORDS}
                        </th>
                        <th scope="col">Share of food and drink</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sellers.map((item) => {
                        const part =
                          item.shareOfSales === undefined
                            ? undefined
                            : Math.round(Number(item.shareOfSales) * 100);
                        return (
                          <tr key={item.menuItemId ?? item.name}>
                            <th scope="row" className={rowHead}>
                              {item.name}
                            </th>
                            <td className="text-right tabular-nums">
                              {(item.sold ?? 0).toLocaleString("en-US")}
                            </td>
                            <td className="text-right tabular-nums">
                              {money(item.foodSales)}
                            </td>
                            <td>
                              {part === undefined ? null : (
                                <span className="flex items-center gap-2">
                                  <span
                                    aria-hidden
                                    className="bg-soft block h-2 w-24 overflow-hidden rounded-full"
                                  >
                                    <span
                                      className="block h-full rounded-full bg-[var(--chart-1)]"
                                      style={{
                                        width: `${Math.min(part, 100)}%`,
                                      }}
                                    />
                                  </span>
                                  <span className="tabular-nums">{part}%</span>
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
            {taken.length > 0 && (
              <Card aria-labelledby={id("till")} className="min-w-0">
                <CardHead
                  id={id("till")}
                  title="What tills took"
                  sub="Each payment with its tip, before refunds. Cancelled orders count too."
                />
                <div
                  className="overflow-x-auto pb-2"
                  {...scrolls("What tills took")}
                >
                  <table className={tableClass}>
                    <thead>
                      <tr>
                        <th scope="col">How</th>
                        {["Payments", "Taken", "Tips in it", "Refunded"].map(
                          (head) => (
                            <th key={head} scope="col" className="text-right">
                              {head}
                            </th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {taken.map((row) => (
                        <tr key={row.name}>
                          <th scope="row" className={rowHead}>
                            {row.name}
                          </th>
                          {[
                            ["payments", row.payments ?? 0],
                            ["taken", money(row.amount)],
                            ["tips", money(row.tips)],
                            ["refunded", money(row.refunded)],
                          ].map(([column, value]) => (
                            <td
                              key={column}
                              className="text-right tabular-nums"
                            >
                              {value}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
            {given.length > 0 && (
              <Card aria-labelledby={id("staff-off")} className="min-w-0">
                <CardHead
                  id={id("staff-off")}
                  title="What staff took off"
                  sub="Discounts on whole orders and on single dishes, by who gave them."
                />
                <div
                  className="overflow-x-auto pb-2"
                  {...scrolls("What staff took off")}
                >
                  <table className={tableClass}>
                    <thead>
                      <tr>
                        <th scope="col">Who</th>
                        {[
                          "Orders",
                          "Whole orders",
                          "Dishes",
                          "Free dishes",
                          "All of it",
                        ].map((head) => (
                          <th key={head} scope="col" className="text-right">
                            {head}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {given.map((row) => (
                        <tr key={row.userId ?? row.name}>
                          <th scope="row" className={rowHead}>
                            {row.name}
                          </th>
                          {[
                            ["orders", row.orders ?? 0],
                            ["whole", money(row.wholeOrders)],
                            ["dishes", money(row.dishes)],
                            [
                              "free",
                              row.freeDishes
                                ? `${row.freeDishes} for ${money(row.freeAmount)}`
                                : 0,
                            ],
                            ["all", money(row.amount)],
                          ].map(([column, value]) => (
                            <td
                              key={column}
                              className="text-right tabular-nums"
                            >
                              {value}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </div>
        )}

        <div className="grid min-w-0 gap-4">
          {how.length > 0 && (
            <Card aria-labelledby={id("how")} className="min-w-0">
              <CardHead id={id("how")} title="How guests order">
                <AsTable on={howAsTable} onChange={setHowAsTable} />
              </CardHead>
              <div className="grid gap-3 px-4 pb-4">
                {howAsTable ? (
                  <table className={tableClass}>
                    <caption className="sr-only">How guests order</caption>
                    <thead>
                      <tr>
                        <th scope="col">How</th>
                        <th scope="col">Orders</th>
                        <th scope="col">{SALES_WORDS}</th>
                        <th scope="col">Average order, food and drink</th>
                      </tr>
                    </thead>
                    <tbody>
                      {how.map((row) => (
                        <tr key={row.fulfillment}>
                          <th scope="row" className={rowHead}>
                            {fulfillmentName(row.fulfillment)}
                          </th>
                          <td>{row.orders ?? 0}</td>
                          <td>{money(row.sales)}</td>
                          <td>{money(row.averageOrder)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : howOrders > 0 ? (
                  <>
                    <div
                      role="img"
                      aria-label={`${how
                        .map(
                          (row) =>
                            `${fulfillmentName(row.fulfillment)} ${share(row.orders, howOrders)} percent of orders`,
                        )
                        .join(", ")}.`}
                      className="flex h-9 overflow-hidden rounded-md text-sm font-bold"
                    >
                      {how.map((row, index) => (
                        <span
                          key={row.fulfillment}
                          title={`${fulfillmentName(row.fulfillment)}: ${share(row.orders, howOrders)}% of orders`}
                          className={`flex items-center px-2 ${barTones[index] ?? barTones[2]}`}
                          style={{
                            width: `${share(row.orders, howOrders)}%`,
                          }}
                        >
                          {(share(row.orders, howOrders) ?? 0) >= 12
                            ? `${share(row.orders, howOrders)}%`
                            : ""}
                        </span>
                      ))}
                    </div>
                    <p className="flex flex-wrap gap-4 text-sm">
                      {how.map((row, index) => (
                        <span
                          key={row.fulfillment}
                          className="flex items-center gap-1.5"
                        >
                          <i
                            aria-hidden
                            className={`block size-3 rounded-sm ${barTones[index] ?? barTones[2]}`}
                          />
                          {fulfillmentName(row.fulfillment)}
                        </span>
                      ))}
                    </p>
                  </>
                ) : null}
                <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
                  {how.map((row) => (
                    <div key={row.fulfillment} className="contents">
                      <dt className="text-mut">
                        Average {fulfillmentName(row.fulfillment).toLowerCase()}{" "}
                        order, food and drink
                      </dt>
                      <dd className="m-0 text-right tabular-nums">
                        {money(row.averageOrder)}
                      </dd>
                    </div>
                  ))}
                  {promo !== undefined && (
                    <div className="contents">
                      <dt className="text-mut">Orders with a promo code</dt>
                      <dd className="m-0 text-right tabular-nums">{promo}%</dd>
                    </div>
                  )}
                  {totals?.tips !== undefined && (
                    <div className="contents">
                      <dt className="text-mut">Tips</dt>
                      <dd className="m-0 text-right tabular-nums">
                        {money(totals.tips)}
                      </dd>
                    </div>
                  )}
                  {Number(totals?.serviceCharges) > 0 && (
                    <div className="contents">
                      <dt className="text-mut">Service charges</dt>
                      <dd className="m-0 text-right tabular-nums">
                        {money(totals?.serviceCharges)}
                      </dd>
                    </div>
                  )}
                  {totals?.refunded !== undefined && (
                    <div className="contents">
                      <dt className="text-mut">Refunded</dt>
                      <dd className="m-0 text-right tabular-nums">
                        {money(totals.refunded)}
                        {refundedShare !== undefined
                          ? ` · ${refundedShare}% of sales`
                          : ""}
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            </Card>
          )}

          <Sums
            id={id("channels")}
            title="Sales by channel"
            first="Channel"
            rows={(report.byChannel ?? []).map((row) => ({
              ...row,
              name: channelName(row.channel),
            }))}
            money={money}
          />
          <Sums
            id={id("pay")}
            title="Ways to pay"
            first="How"
            rows={pay}
            money={money}
          />
        </div>
      </div>

      {exempt.length > 0 && (
        <Card aria-labelledby={id("exempt")} className="min-w-0">
          <CardHead
            id={id("exempt")}
            title="Tax exempt orders"
            sub={
              moreExempt(report) ??
              "For your accountant: who bought without sales tax, and the number of their certificate."
            }
          />
          <div
            className="overflow-x-auto pb-2"
            {...scrolls("Tax exempt orders")}
          >
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Day</th>
                  <th scope="col">Buyer</th>
                  <th scope="col">Certificate</th>
                  <th scope="col" className="text-right">
                    {FOOD_WORDS}
                  </th>
                  <th scope="col" className="text-right">
                    Refunded
                  </th>
                </tr>
              </thead>
              <tbody>
                {exempt.map((order) => (
                  <tr key={order.orderId}>
                    <th scope="row" className={rowHead}>
                      <Link
                        href={adminHref(`/orders/${order.orderId}`, locationId)}
                        className={linkClass}
                      >
                        {order.orderNumber}
                      </Link>
                    </th>
                    <td>{dayWords(order.day)}</td>
                    <td>{order.name}</td>
                    <td>{order.number}</td>
                    <td className="text-right tabular-nums">
                      {money(order.foodSales)}
                    </td>
                    <td className="text-right tabular-nums">
                      {money(order.refunded)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </section>
  );
}

/** Pickup, delivery and for here, each told from the one beside it. */
const barTones = [
  "bg-[#1b64be] text-white",
  "bg-[var(--chart-2)] text-ink",
  "bg-[var(--chart-4)] text-white",
];

/** Orders and sales, one row for each channel or way to pay. */
function Sums({
  id,
  title,
  first,
  rows,
  money,
}: {
  id: string;
  title: string;
  /** The heading over the names. */
  first: string;
  rows: { name?: string; orders?: number; sales?: string }[];
  money: (amount: string | undefined) => string;
}) {
  if (rows.length === 0) return null;
  return (
    <Card aria-labelledby={id} className="min-w-0">
      <CardHead id={id} title={title} />
      <div className="overflow-x-auto pb-2" {...scrolls(title)}>
        <table className={tableClass}>
          <thead>
            <tr>
              <th scope="col">{first}</th>
              <th scope="col" className="text-right">
                Orders
              </th>
              <th scope="col" className="text-right">
                {SALES_WORDS}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name}>
                <th scope="row" className={rowHead}>
                  {row.name}
                </th>
                <td className="text-right tabular-nums">{row.orders ?? 0}</td>
                <td className="text-right tabular-nums">{money(row.sales)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
