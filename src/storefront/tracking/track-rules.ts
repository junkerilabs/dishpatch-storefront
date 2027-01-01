import type { OrderResponse } from "@/api/generated/model";
import { howPaid } from "@/lib/how-paid";

/** Where the tracking page lives. The backend emails this same address. */
export const trackPath = "/orders/lookup";
export const trackHref = (order: Pick<OrderResponse, "id" | "guestToken">) =>
  order.guestToken
    ? `${trackPath}?token=${encodeURIComponent(order.guestToken)}`
    : `${trackPath}?order=${encodeURIComponent(order.id ?? "")}`;

/** An order confirmed within this long of being placed accepted itself. */
export const acceptedByItselfMs = 10_000;

export type StepState = "done" | "now" | "later";
export type Step = {
  key: string;
  label: string;
  state: StepState;
  /** When the order reached this step, from its history. */
  at?: string;
};
export type Tracking = {
  /** What the page says first, and tells a screen reader on a change. */
  headline: string;
  detail?: string;
  steps: Step[];
  /** No more changes will come: the page can stop asking. */
  finished: boolean;
  cancelled: boolean;
  /** Who cancelled it, why, and what happens to the money. */
  cancellation?: Cancellation;
};
export type Cancellation = {
  /**
   * The restaurant's staff, the customer who placed it, or nobody the
   * backend names (it cancels an order by itself, for instance one whose
   * card payment never arrived).
   */
  by: "restaurant" | "customer" | undefined;
  at?: string;
  reason?: string;
  money: CancelledMoney;
};
/**
 * What a cancelled order means for the guest's money, from what the server
 * reports: a refund of an amount, nothing paid, or paid with no refund yet.
 */
export type CancelledMoney =
  | { kind: "refunded" | "partly"; amount: string | undefined }
  | { kind: "unpaid" | "cash" | "paid" };

type Flow = { key: string; label: string; statuses: string[] }[];
const pickup: Flow = [
  { key: "received", label: "Order received", statuses: ["PENDING"] },
  { key: "confirmed", label: "Confirmed", statuses: ["CONFIRMED"] },
  { key: "kitchen", label: "In the kitchen", statuses: ["PREPARING"] },
  {
    key: "ready",
    label: "Ready for pickup",
    statuses: ["READY_FOR_PICKUP", "READY"],
  },
  { key: "done", label: "Picked up", statuses: ["PICKED_UP"] },
];
const delivery: Flow = [
  { key: "received", label: "Order received", statuses: ["PENDING"] },
  { key: "confirmed", label: "Confirmed", statuses: ["CONFIRMED"] },
  {
    key: "kitchen",
    label: "In the kitchen",
    statuses: ["PREPARING", "READY", "READY_FOR_PICKUP"],
  },
  { key: "out", label: "Out for delivery", statuses: ["OUT_FOR_DELIVERY"] },
  { key: "done", label: "Delivered", statuses: ["DELIVERED"] },
];

const headlines: Record<string, Record<string, string>> = {
  PICKUP: {
    received: "We have your order",
    confirmed: "Your order is confirmed",
    kitchen: "Your order is in the kitchen",
    ready: "Your order is ready",
    done: "Your order was picked up",
  },
  DELIVERY: {
    received: "We have your order",
    confirmed: "Your order is confirmed",
    kitchen: "Your order is in the kitchen",
    out: "Your order is on its way",
    done: "Your order was delivered",
  },
};

/**
 * The steps of an order as a guest reads them. Steps the kitchen skipped read
 * as done. "Order received" and "Confirmed" are one step unless the order
 * waited, or is waiting, for a person at the restaurant to accept it.
 */
export function trackingOf(order: OrderResponse): Tracking {
  const isDelivery = order.fulfillment === "DELIVERY";
  const flow = isDelivery ? delivery : pickup;
  const status = order.status ?? "";
  const history = order.history ?? [];
  const reached = (statuses: string[]) =>
    history.find((entry) => entry.to && statuses.includes(entry.to))?.changedAt;

  if (status === "CANCELLED") {
    const end = history.findLast((entry) => entry.to === "CANCELLED");
    // What the order had reached before it was cancelled, then the end.
    const before = flow
      .map((step) => ({
        key: step.key,
        label: step.label,
        state: "done" as const,
        at: step.key === "received" ? order.placedAt : reached(step.statuses),
      }))
      .filter((step) => step.key === "received" || step.at);
    const by = !end?.changedBy
      ? undefined
      : end.changedBy === order.customerId
        ? ("customer" as const)
        : ("restaurant" as const);
    return {
      headline: "This order was cancelled",
      steps: [
        ...before,
        {
          key: "cancelled",
          label:
            by === "restaurant"
              ? "Cancelled by the restaurant"
              : by === "customer"
                ? "Cancelled by you"
                : "Cancelled",
          state: "now",
          at: end?.changedAt,
        },
      ],
      finished: true,
      cancelled: true,
      cancellation: {
        by,
        at: end?.changedAt,
        reason: end?.reason?.trim() || undefined,
        money: cancelledMoney(order),
      },
    };
  }

  const current = flow.findIndex((step) => step.statuses.includes(status));
  // A status this version does not know: say so, and keep the page whole.
  if (current === -1)
    return {
      headline: "Other",
      detail:
        "Your order has a status this page does not know yet. Please call the restaurant if you need to check on it.",
      steps: flow.map((step) => ({
        key: step.key,
        label: step.label,
        state: "later" as const,
        at: reached(step.statuses),
      })),
      finished: false,
      cancelled: false,
    };

  // A card order waits for its payment, not for a person. A cash order that
  // is still pending, or that was pending for a while, waits for a person.
  const waitsForStaff =
    status === "PENDING" && order.payment !== "AWAITING_CARD_PAYMENT";
  // The backend does not say who accepted an order. One accepted by itself
  // is confirmed in the same moment it is placed, so a cash order confirmed
  // noticeably later was accepted by a person.
  const confirmedAt = Date.parse(reached(["CONFIRMED"]) ?? "");
  const placedAt = Date.parse(order.placedAt ?? "");
  const waitedForStaff =
    order.payment === "CASH_DUE" && confirmedAt - placedAt > acceptedByItselfMs;
  const apart = waitsForStaff || waitedForStaff;

  const steps: Step[] = flow.map((step, index) => ({
    key: step.key,
    label: step.label,
    state: index < current ? "done" : index === current ? "now" : "later",
    at:
      step.key === "received"
        ? order.placedAt
        : (reached(step.statuses) ??
          // A skipped step has no time of its own.
          undefined),
  }));
  const last = current === flow.length - 1;
  if (last) for (const step of steps) step.state = "done";

  const key = flow[current]?.key ?? "received";
  let headline =
    headlines[isDelivery ? "DELIVERY" : "PICKUP"]?.[key] ??
    "We have your order";
  let detail: string | undefined;
  if (status === "PENDING" && order.payment === "AWAITING_CARD_PAYMENT") {
    headline = "Your order is waiting for its payment";
    detail = "The kitchen starts once the card payment arrives.";
  } else if (waitsForStaff) {
    detail = "The restaurant will confirm it shortly.";
  } else if (
    isDelivery &&
    (status === "READY" || status === "READY_FOR_PICKUP")
  )
    detail = "Packed and waiting for the driver.";

  return {
    headline,
    detail,
    steps: apart ? steps : merged(steps),
    finished: last,
    cancelled: false,
  };
}

function cancelledMoney(order: OrderResponse): CancelledMoney {
  const totals = order.totals;
  switch (order.payment as string | undefined) {
    case "REFUNDED":
      return { kind: "refunded", amount: totals?.refunded ?? totals?.total };
    case "PARTIALLY_REFUNDED":
      return { kind: "partly", amount: totals?.refunded };
    case "PAID":
      return { kind: "paid" };
    case "CASH_DUE":
      return { kind: "cash" };
    default:
      return { kind: "unpaid" };
  }
}

/** "Order received" and "Confirmed" as one step. */
function merged(steps: Step[]): Step[] {
  const [received, confirmed, ...rest] = steps;
  if (!received || !confirmed) return steps;
  const state: StepState =
    confirmed.state === "later" ? received.state : confirmed.state;
  return [
    {
      key: "received",
      label: "Order received and confirmed",
      state,
      at: received.at,
    },
    ...rest,
  ];
}

const paidWords = {
  card: "Paid online",
  cash: "Paid in cash",
  till: "Paid in cash",
  parts: "Paid",
  elsewhere: "Paid",
  other: "Paid",
} as const;

/** How the order is paid, in a few words. There is no card number to show. */
export function paymentLine(order: {
  payment?: string;
  paymentMethod?: string;
}) {
  const paid = paidWords[howPaid(order)];
  switch (order.payment) {
    case "PAID":
      return paid;
    case "AWAITING_CARD_PAYMENT":
      return "Not paid yet";
    case "CASH_DUE":
      return "Pay in cash";
    case "PARTIALLY_REFUNDED":
      return `${paid}, partly refunded`;
    case "REFUNDED":
      return "Refunded";
    default:
      return undefined;
  }
}

/** How often the page asks for changes: slower while it is in the background. */
export const askEveryMs = (hidden: boolean, finished: boolean) =>
  finished ? (false as const) : hidden ? 30_000 : 5_000;

// The address is typed by whoever made the link, and both values go into the
// path of an API call. Anything that is not a plain link or order id is
// treated as no link at all, so a crafted address cannot reach another path.
const linkShape = /^[A-Za-z0-9_-]{1,100}$/;
const idShape =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const orderLinkFrom = (value: string | null) =>
  value && linkShape.test(value) ? value : undefined;
export const orderIdFrom = (value: string | null) =>
  value && idShape.test(value) ? value : undefined;

/** A guest types "#A-200" or "a-200 ": the number itself is sent. */
export const orderNumberFrom = (typed: string) =>
  typed.trim().replace(/^#\s*/, "").slice(0, 40);

/**
 * What the form says when no order was opened. A wrong number, a wrong email
 * and an order that is not this restaurant's all get the same words, so the
 * form cannot be used to learn which orders or addresses exist.
 */
export function lookupProblem(problem: {
  status: number;
  code?: string;
  retryAfter?: number;
}): string {
  if (problem.status === 429) {
    const minutes = Math.ceil((problem.retryAfter ?? 0) / 60);
    return minutes > 1
      ? `Too many tries. Please try again in ${minutes} minutes.`
      : problem.retryAfter
        ? "Too many tries. Please try again in a minute."
        : "Too many tries. Please wait a while, then try again.";
  }
  if (
    problem.code === "TURNSTILE_REQUIRED" ||
    problem.code === "TURNSTILE_FAILED"
  )
    return "Please complete the check below, then try again.";
  if (problem.status >= 500 || problem.status === 0)
    return "We could not look for your order just now. Please try again in a moment.";
  return "We could not find an order with that number and email. Check both and try again.";
}
