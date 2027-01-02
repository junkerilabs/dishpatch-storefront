import type {
  ListOrdersParams,
  OrderSummaryResponse,
} from "@/api/generated/model";
import type { ChipTone } from "@/components/admin/chip";
import { formatDate } from "@/lib/format";
import type { ListParams } from "../list-params";
import { momentOf } from "../promos/promo-rules";
import { daysIn, rangeOf, todayIn } from "../reports/reports-rules";
import { paymentWords, statusWords } from "./order-rules";

// The orders the kitchen is done with: which to ask for, and their words.

/** The statuses an order ends in. */
export const pastStatuses = [
  "PICKED_UP",
  "DELIVERED",
  "SERVED",
  "CANCELLED",
] as const;

/** What the address keeps, so a search can be shared and Back returns to it. */
export const pastFilters = ["view", "days", "status", "kind"] as const;

export const dayChoices = [
  { value: "1", label: "Today" },
  { value: "", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "all", label: "All dates" },
] as const;

export const kindChoices = [
  { value: "PICKUP", label: "Pickup" },
  { value: "DELIVERY", label: "Delivery" },
  { value: "FOR_HERE", label: "For here" },
] as const;

/** What to ask the backend for. Days are counted where the restaurant is. */
export function pastQuery(
  { q, filters }: Pick<ListParams, "q" | "filters">,
  locationId: string | undefined,
  timeZone: string | undefined,
  now: Date,
): ListOrdersParams {
  const status = pastStatuses.find((one) => one === filters.status);
  const kind = kindChoices.find((one) => one.value === filters.kind)?.value;
  const days = Number(filters.days || 7);
  const from =
    days > 0
      ? momentOf(
          rangeOf(days, todayIn(timeZone, now)).from,
          "00:00",
          timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
        )
      : undefined;
  return {
    locationId,
    statuses: status ? [status] : [...pastStatuses],
    ...(kind ? { fulfillment: kind } : {}),
    ...(from ? { from: from.toISOString() } : {}),
    // The backend takes at most 100 characters.
    ...(q.trim() ? { search: q.trim().slice(0, 100) } : {}),
    size: 25,
  };
}

/** How the order ended. Money given back says more than "Picked up". */
export function endedAs(order: OrderSummaryResponse): {
  tone: ChipTone;
  words: string;
} {
  if (order.status === "CANCELLED") return { tone: "bad", words: "Cancelled" };
  if (order.payment === "PARTIALLY_REFUNDED" || order.payment === "REFUNDED")
    return { tone: "warn", words: paymentWords(order) };
  return { tone: "ok", words: statusWords(order.status) };
}

/** "Today, 12:42 PM", "Yesterday, 8:20 PM", "Wed, Dec 30, 6:05 PM". */
export function whenPlaced(
  instant: string | undefined,
  timeZone: string | undefined,
  now: Date,
) {
  if (!instant) return "";
  const time = formatDate(instant, timeZone, {
    hour: "numeric",
    minute: "2-digit",
  });
  const today = todayIn(timeZone, now);
  const day = todayIn(timeZone, new Date(instant));
  if (day === today) return `Today, ${time}`;
  if (day === rangeOf(2, today).from) return `Yesterday, ${time}`;
  const date = formatDate(instant, timeZone, {
    weekday: "short",
    month: "short",
    day: "numeric",
    // Last week needs no year, in January either.
    year: daysIn(day, today) > 300 ? "numeric" : undefined,
  });
  return `${date}, ${time}`;
}

/** "2 × Chicken momo, 1 × Masala chiya" */
export const itemWords = (order: OrderSummaryResponse) =>
  (order.lines ?? [])
    .map((line) => `${line.quantity} × ${line.itemName}`)
    .join(", ");
