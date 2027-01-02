"use client";

import { useQueries } from "@tanstack/react-query";
import {
  ClockIcon,
  CreditCardIcon,
  type LucideIcon,
  PrinterIcon,
  UtensilsIcon,
} from "lucide-react";
import Link from "next/link";
import {
  getListFlaggedPaymentsQueryKey,
  useListFlaggedPayments,
} from "@/api/generated/endpoints/flagged-payment-controller/flagged-payment-controller";
import { getListPrintersQueryOptions } from "@/api/generated/endpoints/printer-controller/printer-controller";
import { getGetLocationMenuQueryOptions } from "@/api/generated/endpoints/public-menu-controller/public-menu-controller";
import type {
  LocationSummary,
  OrderSummaryResponse,
} from "@/api/generated/model";
import { buttonClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { useWorksHere } from "../locations";
import { useNow } from "../orders/use-open-orders";
import {
  dishesNeed,
  type Need,
  ordersNeed,
  paymentsNeed,
  printerNeed,
} from "./needs-rules";

const refetchInterval = 60_000;
const icons: Record<Need["kind"], LucideIcon> = {
  order: ClockIcon,
  printer: PrinterIcon,
  dishes: UtensilsIcon,
  payment: CreditCardIcon,
};

/** What waits for a person, each with one button. Nothing when all is well. */
export function NeedsYou({
  orders,
  places,
  kept,
}: {
  /** The open orders, as the dashboard has them. */
  orders: readonly OrderSummaryResponse[];
  /** The locations on screen. */
  places: readonly LocationSummary[];
  /** The location in the address. */
  kept: string | undefined;
}) {
  const now = useNow();
  const ids = places.map(({ id }) => id ?? "");
  const printers = useQueries({
    queries: ids.map((id) =>
      getListPrintersQueryOptions(
        id,
        { size: 50 },
        { query: { refetchInterval } },
      ),
    ),
  });
  const menus = useQueries({
    queries: ids.map((id) =>
      getGetLocationMenuQueryOptions(id, { query: { refetchInterval } }),
    ),
  });
  const flaggedQuery = { size: 50 };
  const flagged = useListFlaggedPayments(flaggedQuery, {
    query: {
      queryKey: getListFlaggedPaymentsQueryKey(flaggedQuery),
      enabled: useWorksHere(),
      refetchInterval,
    },
  });

  const needs = [
    ...ordersNeed(orders, now, kept),
    ...places.flatMap((place, index) =>
      printerNeed(
        printers[index]?.data?.data.content ?? [],
        place,
        now,
        places.length > 1,
      ),
    ),
    ...dishesNeed(
      places.map(({ id }, index) => ({
        menu: menus[index]?.data?.data,
        locationId: id,
      })),
    ),
    ...paymentsNeed(flagged.data?.data.content ?? [], ids),
  ];
  if (needs.length === 0) return null;
  return (
    <Card aria-labelledby="dash-needs">
      <CardHead id="dash-needs" title="Action needed" />
      <ul className="m-0 grid list-none p-0 lg:grid-cols-2">
        {needs.map(({ id, kind, urgent, title, line, act, href }) => {
          const Icon = icons[kind];
          return (
            <li
              key={id}
              className="border-line flex items-center gap-3 border-t px-4 py-2.5 lg:odd:border-r"
            >
              <span
                className={`flex size-10 flex-none items-center justify-center rounded-md ${urgent ? "bg-badbg text-badtx" : "bg-warnbg text-warntx"}`}
              >
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <b className="block leading-[1.3]">{title}</b>
                {line ? (
                  <span className="text-mut block truncate text-[13px]">
                    {line}
                  </span>
                ) : null}
              </span>
              <Link href={href} className={buttonClass("outline", true)}>
                {act}
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
