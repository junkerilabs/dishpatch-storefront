import type {
  OrderStatusRequestStatus,
  OrderSummaryResponse,
} from "@/api/generated/model";

// What the kitchen's list shows and does. The backend decides which moves
// are allowed (its OrderTransitions); this picks the one next step a row
// offers, and the words for it.

/** The statuses of an order the kitchen still has to do something about. */
export const openStatuses = [
  "PENDING",
  "CONFIRMED",
  "PREPARING",
  "READY_FOR_PICKUP",
  "READY",
  "OUT_FOR_DELIVERY",
] as const;

export type Stage = "new" | "preparing" | "ready" | "out";
export const stages: readonly Stage[] = ["new", "preparing", "ready", "out"];
export const stageNames: Record<Stage, string> = {
  new: "New",
  preparing: "Preparing",
  ready: "Ready",
  out: "Out for delivery",
};
export const stageTones = {
  new: "acc",
  preparing: "warn",
  ready: "ok",
  out: "info",
} as const;

/**
 * Where an open order is, in the kitchen's words. An order is accepted by
 * itself and arrives as CONFIRMED; a location that accepts by hand has them
 * wait as PENDING. Both are "New". Anything else is not open.
 */
export function stageOf(order: OrderSummaryResponse): Stage | undefined {
  switch (order.status) {
    case "PENDING":
    case "CONFIRMED":
      return "new";
    case "PREPARING":
      return "preparing";
    case "READY_FOR_PICKUP":
    case "READY":
      return "ready";
    case "OUT_FOR_DELIVERY":
      return "out";
    default:
      return undefined;
  }
}

/** An online order whose card payment has not gone through yet. */
export const isUnpaid = (order: OrderSummaryResponse) =>
  order.payment === "AWAITING_CARD_PAYMENT";

export type Step = { label: string; to: OrderStatusRequestStatus };

/**
 * The one button a row offers. An unpaid online order has none: it can only
 * wait or be cancelled.
 */
export function nextStep(order: OrderSummaryResponse): Step | undefined {
  if (isUnpaid(order)) return undefined;
  const delivery = order.fulfillment === "DELIVERY";
  switch (stageOf(order)) {
    case "new":
      return { label: "Start preparing", to: "PREPARING" };
    case "preparing":
      return {
        label: "Mark ready",
        to: delivery ? "READY" : "READY_FOR_PICKUP",
      };
    case "ready":
      return delivery
        ? { label: "Send out", to: "OUT_FOR_DELIVERY" }
        : { label: "Picked up", to: "PICKED_UP" };
    case "out":
      return { label: "Delivered", to: "DELIVERED" };
    default:
      return undefined;
  }
}

const placed = (order: OrderSummaryResponse) =>
  Date.parse(order.placedAt ?? "") || 0;

/** New orders first, then the longest wait. */
export function sortOpen(orders: readonly OrderSummaryResponse[]) {
  return orders
    .filter((order) => stageOf(order))
    .sort(
      (a, b) =>
        Number(stageOf(b) === "new") - Number(stageOf(a) === "new") ||
        placed(a) - placed(b),
    );
}

/** "Just now", "9 min ago", "1 hr 5 min ago". */
export function ago(instant: string | undefined, now: number) {
  const then = Date.parse(instant ?? "");
  if (Number.isNaN(then)) return "";
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} hr ${rest} min ago` : `${hours} hr ago`;
}

/** How the order is paid, in the words on the board. */
export function paymentWords(order: OrderSummaryResponse) {
  switch (order.payment) {
    case "PAID":
      return "Paid";
    case "CASH_DUE":
      return order.fulfillment === "DELIVERY"
        ? "Cash on delivery"
        : "Pay at pickup";
    case "AWAITING_CARD_PAYMENT":
      return "Not paid yet";
    case "PARTIALLY_REFUNDED":
      return "Partly refunded";
    case "REFUNDED":
      return "Refunded";
    default:
      return "";
  }
}

export const fulfillmentWords = (order: OrderSummaryResponse) =>
  order.fulfillment === "DELIVERY"
    ? "Delivery"
    : order.fulfillment === "PICKUP"
      ? "Pickup"
      : "Other";

/**
 * The rows to show while a finger or the keyboard is on the list: the same
 * orders in the same places, with their newest details. New arrivals wait,
 * and an order that has left keeps its place, shown as it last was, until
 * the hold ends. Then the list is sorted afresh.
 */
export function heldRows(
  shown: readonly OrderSummaryResponse[],
  latest: readonly OrderSummaryResponse[],
): { rows: OrderSummaryResponse[]; waiting: number } {
  const byId = new Map(latest.map((order) => [order.id, order]));
  const shownIds = new Set(shown.map((order) => order.id));
  return {
    rows: shown.map((order) => byId.get(order.id) ?? order),
    waiting: latest.filter((order) => !shownIds.has(order.id)).length,
  };
}
