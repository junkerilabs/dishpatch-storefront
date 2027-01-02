"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import {
  getListOrdersQueryKey,
  listOrders,
  useCountOrdersByStatus,
} from "@/api/generated/endpoints/order-controller/order-controller";
import type { OrderSummaryResponse } from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { Card, Mono } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { FilterSelect, SearchBox } from "@/components/admin/filters";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { formatMoney } from "@/lib/money";
import { nextCursor } from "@/lib/paging";
import { listHref } from "../list-params";
import { useScreenLocation } from "../locations";
import { useListParams } from "../use-list-params";
import { Kind, Source } from "./live-orders";
import {
  openStatuses,
  orderName,
  paymentWords,
  statusWords,
} from "./order-rules";
import { OrdersViews } from "./orders-views";
import {
  dayChoices,
  endedAs,
  itemWords,
  kindChoices,
  pastFilters,
  pastQuery,
  pastStatuses,
  whenPlaced,
} from "./past-rules";
import { useNow } from "./use-open-orders";

/** The orders that are finished or cancelled, newest first, with a search. */
export function PastOrders() {
  const { params, go, replace } = useListParams({ filters: pastFilters });
  const { filters, q } = params;
  const { locationId, timeZone, locations, ready } = useScreenLocation();
  const now = new Date(useNow(60_000));
  const query = pastQuery(params, locationId, timeZone, now);

  const counts = useCountOrdersByStatus(
    { locationId },
    { query: { enabled: ready, refetchInterval: 60_000 } },
  );
  const open = counts.data?.data.statuses
    ?.filter(({ status }) => openStatuses.some((one) => one === status))
    .reduce((sum, { orders }) => sum + (orders ?? 0), 0);

  const pages = useInfiniteQuery({
    queryKey: [...getListOrdersQueryKey(query), "pages"],
    queryFn: ({ pageParam, signal }) =>
      listOrders({ ...query, cursor: pageParam }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => nextCursor(last.data),
    enabled: ready,
    // The rows stay while the next answer is on its way.
    placeholderData: (previous) => previous,
  });
  const rows = pages.data?.pages.flatMap((page) => page.data.orders ?? []);

  const placed = (order: OrderSummaryResponse) =>
    whenPlaced(
      order.placedAt,
      locations.find(({ id }) => id === order.locationId)?.timeZone ?? timeZone,
      now,
    );
  const total = ({ total: amount, currency }: OrderSummaryResponse) =>
    formatMoney({ amount, currency });
  const link = (order: OrderSummaryResponse) => (
    // The order's page keeps the search, so its way back returns to it.
    <Link
      href={listHref(`/admin/orders/${order.id}`, params)}
      className="inline-flex items-center underline underline-offset-[3px] max-md:min-h-11"
    >
      <Mono className="text-base font-bold">#{order.orderNumber}</Mono>
    </Link>
  );
  const ended = (order: OrderSummaryResponse) => {
    const { tone, words } = endedAs(order);
    return <Chip tone={tone}>{words}</Chip>;
  };

  return (
    <PageMain>
      <PageHeader title="Orders">
        <OrdersViews view="past" open={open} />
      </PageHeader>
      <Card aria-label="Past orders" aria-busy={pages.isFetching}>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <SearchBox
            label="Search past orders"
            placeholder="Name, phone or order number"
            value={q}
            onSearch={(text) => replace({ q: text })}
          />
          <span className="flex flex-wrap gap-2 max-md:w-full max-md:[&>*]:min-w-0 max-md:[&>*]:flex-1">
            <FilterSelect
              aria-label="Date"
              value={filters.days ?? ""}
              onChange={({ target }) => go({ filters: { days: target.value } })}
            >
              {dayChoices.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              aria-label="Status"
              value={filters.status ?? ""}
              onChange={({ target }) =>
                go({ filters: { status: target.value } })
              }
            >
              <option value="">All statuses</option>
              {pastStatuses.map((status) => (
                <option key={status} value={status}>
                  {statusWords(status)}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              aria-label="Order type"
              value={filters.kind ?? ""}
              onChange={({ target }) => go({ filters: { kind: target.value } })}
              // Too narrow for three on a phone, unless a link set this one.
              className={filters.kind ? undefined : "max-md:hidden"}
            >
              <option value="">All types</option>
              {kindChoices.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </FilterSelect>
          </span>
        </div>

        {pages.isError ? (
          <div className="px-4 pb-4">
            <ProblemNotice
              title="Orders could not be loaded"
              error={pages.error}
              onRetry={() => void pages.refetch()}
            />
          </div>
        ) : null}
        {!rows ? (
          pages.isError ? null : (
            <p role="status" className="text-mut px-4 py-8 text-center">
              Loading past orders…
            </p>
          )
        ) : rows.length === 0 ? (
          <div className="text-mut grid justify-items-center gap-3 px-4 py-8 text-center">
            <p role="status">No past orders found.</p>
            {filters.days === "all" ? null : (
              <Button small onClick={() => go({ filters: { days: "all" } })}>
                Search all dates
              </Button>
            )}
          </div>
        ) : (
          <>
            <table className="dp-table max-md:hidden" aria-label="Past orders">
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Guest</th>
                  <th scope="col">Items</th>
                  <th scope="col">Placed</th>
                  <th scope="col" className="num">
                    Total
                  </th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((order) => (
                  <tr
                    key={order.id}
                    data-order={order.id}
                    className="[&>td]:align-top"
                  >
                    <td>
                      {link(order)}
                      <span className="text-mut block text-[13px]">
                        <Kind order={order} />
                      </span>
                      <span className="text-mut block text-[13px] empty:hidden">
                        <Source order={order} />
                      </span>
                    </td>
                    <td>
                      <b className="text-[15px]">{orderName(order)}</b>
                    </td>
                    <td>{itemWords(order)}</td>
                    <td className="whitespace-nowrap">{placed(order)}</td>
                    <td className="num">
                      <b className="text-[15px]">{total(order)}</b>
                      {paymentWords(order) === endedAs(order).words ? null : (
                        <span className="text-mut block text-[13px]">
                          {paymentWords(order)}
                        </span>
                      )}
                    </td>
                    <td>{ended(order)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul
              aria-label="Past orders"
              className="m-0 list-none p-0 text-sm md:hidden"
            >
              {rows.map((order) => (
                <li
                  key={order.id}
                  data-order={order.id}
                  className="border-line grid gap-0.5 border-t px-4 py-2.5"
                >
                  <span className="flex items-center justify-between gap-2">
                    {link(order)}
                    {ended(order)}
                  </span>
                  <span className="flex justify-between gap-2 text-[15px]">
                    <b className="min-w-0 [overflow-wrap:anywhere]">
                      {orderName(order)}
                    </b>
                    <b className="tabular-nums">{total(order)}</b>
                  </span>
                  <span className="text-mut flex flex-wrap justify-between gap-x-3 text-[13px]">
                    <Kind order={order} />
                    <span>{placed(order)}</span>
                  </span>
                </li>
              ))}
            </ul>
            {pages.hasNextPage ? (
              <div className="border-line flex items-center justify-center border-t px-4 py-2">
                <Button
                  variant="ghost"
                  busy={pages.isFetchingNextPage}
                  onClick={() => void pages.fetchNextPage()}
                >
                  {pages.isFetchingNextPage ? "Loading…" : "Show more"}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </Card>
    </PageMain>
  );
}
