import type {
  FlaggedPaymentResponse,
  LocationSummary,
  OrderSummaryResponse,
  PrinterResponse,
  PublicMenu,
} from "@/api/generated/model";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { adminHref } from "../locations";
import { printerLine } from "../orders/order-alerts";
import { ago, isUnpaid, stageOf, startsAt } from "../orders/order-rules";
import { todayIn } from "../reports/reports-rules";

// What a person should look at now, each with the one place to settle it.

export type Need = {
  id: string;
  kind: "order" | "printer" | "dishes" | "payment";
  /** Food or a guest is waiting on it. */
  urgent: boolean;
  title: string;
  line?: string;
  act: string;
  href: string;
};

/** How long a new order may wait before it is said out loud. */
export const LATE_AFTER_MINUTES = 10;

/** The first three, and how many more. */
const few = (names: readonly string[]) =>
  names.length > 3
    ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`
    : names.join(", ");

const startedAt = (order: OrderSummaryResponse) =>
  startsAt(order) ?? Date.parse(order.placedAt ?? "");

/** Paid or cash orders the kitchen should have started on by now. */
export function ordersNeed(
  orders: readonly OrderSummaryResponse[],
  now: number,
  kept: string | undefined,
): Need[] {
  const late = orders
    .filter(
      (order) =>
        stageOf(order) === "new" &&
        !isUnpaid(order) &&
        now - startedAt(order) >= LATE_AFTER_MINUTES * 60_000,
    )
    .sort((a, b) => startedAt(a) - startedAt(b));
  const first = late[0];
  if (!first) return [];
  const one = late.length === 1;
  return [
    {
      id: "orders",
      kind: "order",
      urgent: true,
      title: `${late.length} ${one ? "order" : "orders"} not started`,
      line: one
        ? `#${first.orderNumber}, ${ago(new Date(startedAt(first)).toISOString(), now)}`
        : few(late.map((order) => `#${order.orderNumber}`)),
      act: one ? "View order" : "View orders",
      href: one
        ? adminHref(`/orders/${first.id}`, kept)
        : `${adminHref("/orders", kept)}${kept ? "&" : "?"}show=new`,
    },
  ];
}

/** A location's printer that is offline or reports a fault. */
export function printerNeed(
  printers: readonly PrinterResponse[],
  location: LocationSummary,
  now: number,
  /** Say which location, when several are on screen. */
  named: boolean,
): Need[] {
  const { text, trouble, printer } = printerLine(printers);
  if (!trouble) return [];
  const [title = "", hint] = text.split(": ");
  const zone = location.timeZone;
  const seen = printer?.online === false ? printer.lastSeenAt : undefined;
  const today =
    seen && todayIn(zone, new Date(seen)) === todayIn(zone, new Date(now));
  const since = formatDate(seen, zone, {
    ...(today ? {} : { month: "short", day: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
  });
  return [
    {
      id: `printer-${location.id}`,
      kind: "printer",
      urgent: true,
      title: title.replace(/^./, (letter) => letter.toUpperCase()),
      line:
        [
          named ? location.name : undefined,
          since
            ? `Since ${since}`
            : hint?.replace(/^./, (letter) => letter.toUpperCase()),
        ]
          .filter(Boolean)
          .join(" · ") || undefined,
      act: "Check printer",
      href: `${adminHref("/settings", location.id)}&tab=printers`,
    },
  ];
}

/** The dishes guests cannot order now, across the locations on screen. */
export function dishesNeed(
  menus: readonly { menu: PublicMenu | undefined; locationId?: string }[],
): Need[] {
  const gone = menus.flatMap(({ menu, locationId }) =>
    (menu?.categories ?? []).flatMap((category) =>
      (category.items ?? [])
        .filter((item) => item.available === false)
        .map((item) => ({ id: item.id, name: item.name ?? "", locationId })),
    ),
  );
  // A dish of the shared menu can be out at several locations: it is one dish.
  const dishes = [...new Map(gone.map((dish) => [dish.id, dish])).values()];
  if (dishes.length === 0) return [];
  // The menu shows one location's stock at a time.
  const at = gone[0]?.locationId;
  return [
    {
      id: "dishes",
      kind: "dishes",
      urgent: false,
      title: `${dishes.length} ${dishes.length === 1 ? "dish" : "dishes"} sold out`,
      line: few(dishes.map(({ name }) => name)),
      act: dishes.length === 1 ? "View dish" : "View dishes",
      href: `${adminHref("/menu", at)}${at ? "&" : "?"}view=sold-out`,
    },
  ];
}

/** Payments flagged for a look, of the locations on screen. */
export function paymentsNeed(
  flagged: readonly FlaggedPaymentResponse[],
  locationIds: readonly (string | undefined)[],
): Need[] {
  const here = flagged.filter((flag) => locationIds.includes(flag.locationId));
  if (here.length === 0) return [];
  return [
    {
      id: "payments",
      kind: "payment",
      urgent: false,
      title: `${here.length} ${here.length === 1 ? "payment" : "payments"} to review`,
      line: few(
        here.map(({ amount, currency }) => formatMoney({ amount, currency })),
      ),
      act: "Review",
      href: adminHref("/payments/flagged", here[0]?.locationId),
    },
  ];
}
