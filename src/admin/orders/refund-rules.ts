import type {
  OrderItem,
  OrderResponse,
  RefundBody,
  RefundResponse,
} from "@/api/generated/model";
import { ApiProblem, NotSent } from "@/api/http";
import { howPaid } from "@/lib/how-paid";
import { problemText } from "../problems";

// What the refund panel offers and says. The backend works out every amount
// (its refund quote) and decides who may give how much back; this builds the
// request, keeps one request to one refund, and finds the words.

export type RefundKind = "FULL" | "ITEMS" | "AMOUNT";

/**
 * Whether money can go back here, and if not, why. The backend marks a cash
 * order as paid once it is handed over, so `payment` alone cannot tell it
 * from a card order: the way it was paid comes first. An order from before
 * the backend sent `paymentMethod` is judged by `payment`, as it always was.
 * Cash that a till took goes back at the till, which the backend asks for,
 * one paid where it was made goes back there, which the backend asks for too,
 * and a way of paying that is not known here is offered no refund.
 */
export type Refundable =
  | "card"
  | "cash"
  | "till"
  | "parts"
  | "elsewhere"
  | "unpaid"
  | "done"
  | "unknown";
export function refundable(
  order: Pick<OrderResponse, "payment"> & { paymentMethod?: string },
): Refundable {
  const paid = howPaid(order);
  if (paid === "cash" || paid === "till" || paid === "parts") return paid;
  // Its refund is made where it was paid, once it was.
  if (paid === "elsewhere")
    return order.payment === "PAID" ? "elsewhere" : "unpaid";
  if (paid === "other") return "unknown";
  switch (order.payment) {
    case "PAID":
    case "PARTIALLY_REFUNDED":
      return "card";
    case "CASH_DUE":
      return "cash";
    case "AWAITING_CARD_PAYMENT":
      return "unpaid";
    case "REFUNDED":
      return "done";
    default:
      return "unknown";
  }
}

/** How many of a line can still be refunded. */
export const unitsLeft = (line: OrderItem) =>
  Math.max(0, (line.quantity ?? 0) - (line.refundedQuantity ?? 0));

/** An amount as typed, in the form the backend takes: "5" is "5.00". */
export function typedAmount(typed: string): string | undefined {
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(typed.trim());
  if (!match) return undefined;
  const amount = `${Number(match[1])}.${(match[2] ?? "").padEnd(2, "0")}`;
  return /^0\.00$/.test(amount) ? undefined : amount;
}

export type RefundDraft = {
  kind: RefundKind;
  /** Units to refund, by the order line's id. */
  units: Record<string, number>;
  amount: string;
};

/** The request for a draft, or nothing while the draft is not complete. */
export function refundBody(draft: RefundDraft): RefundBody | undefined {
  if (draft.kind === "FULL") return { kind: "FULL" };
  if (draft.kind === "AMOUNT") {
    const amount = typedAmount(draft.amount);
    return amount ? { kind: "AMOUNT", amount } : undefined;
  }
  const items = Object.entries(draft.units)
    .filter(([, units]) => Number.isInteger(units) && units > 0)
    .map(([lineId, units]) => ({ lineId, units }))
    .sort((a, b) => a.lineId.localeCompare(b.lineId));
  return items.length > 0 ? { kind: "ITEMS", items } : undefined;
}

export const refundReasons = [
  "An item was missing",
  "Wrong item",
  "Order arrived late",
  "Quality was not right",
  "Guest changed their mind",
  "Other",
] as const;

/** The reason on record: the one picked, and the note when there is one. */
export function reasonText(reason: string, note: string) {
  const extra = note.trim();
  return (extra ? `${reason}: ${extra}` : reason).slice(0, 500);
}

/**
 * A refund that was sent and got no answer: it may or may not have been
 * made. It is kept exactly as sent, with its key, so that sending it again
 * is the same request and the backend answers with the first refund instead
 * of making a second. Nothing about it can be changed until it is settled.
 */
export type RefundInDoubt = {
  request: RefundBody;
  key: string;
  /** The quoted amount, formatted, to name the refund by. */
  sum: string;
  /** When it was first sent. Never changed: the key's age counts from here. */
  firstSentAt: number;
  /** When the last try ended without an answer, or began. */
  at: number;
  /** Who sent it. Nobody else may send it again. */
  by: string;
};

/**
 * A refund in doubt is not sent again after this long: its key may no longer
 * count. It stays in doubt all the same, until the person has checked.
 */
export const doubtKeptMs = 24 * 3600_000;
/**
 * How long after the last try a refund in doubt must be left alone before
 * it can be put aside: the backend may still be working on it.
 */
export const doubtSettleMs = 60_000;

const doubtPrefix = (orderId: string) => `dp-refund-in-doubt:${orderId}:`;

/** Whether a refund in doubt is too old to send again safely. */
export const doubtExpired = (doubt: RefundInDoubt, now = Date.now()) =>
  now - doubt.firstSentAt >= doubtKeptMs;

function parseDoubt(text: string | null): RefundInDoubt | undefined {
  try {
    const saved = JSON.parse(text ?? "");
    return saved &&
      typeof saved.by === "string" &&
      typeof saved.key === "string" &&
      typeof saved.sum === "string" &&
      typeof saved.at === "number" &&
      typeof saved.firstSentAt === "number" &&
      typeof saved.request?.kind === "string"
      ? saved
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A person's own refund in doubt for an order, kept across a reload of the
 * page. Each person's is kept apart, so one cannot replace another's.
 */
export function readDoubt(
  orderId: string,
  by: string,
): RefundInDoubt | undefined {
  try {
    const found = parseDoubt(sessionStorage.getItem(doubtPrefix(orderId) + by));
    return found?.by === by ? found : undefined;
  } catch {
    return undefined;
  }
}

/** The latest refund in doubt that someone else left on this order. */
export function readOthersDoubt(
  orderId: string,
  me: string,
): RefundInDoubt | undefined {
  try {
    const prefix = doubtPrefix(orderId);
    let latest: RefundInDoubt | undefined;
    for (let index = 0; index < sessionStorage.length; index++) {
      const name = sessionStorage.key(index);
      if (!name?.startsWith(prefix) || name === prefix + me) continue;
      const found = parseDoubt(sessionStorage.getItem(name));
      if (found && found.by !== me && (!latest || found.at > latest.at))
        latest = found;
    }
    return latest;
  } catch {
    return undefined;
  }
}

/** Writes down, or clears, a person's own refund in doubt. */
export function saveDoubt(
  orderId: string,
  by: string,
  doubt: RefundInDoubt | undefined,
) {
  try {
    if (doubt)
      sessionStorage.setItem(doubtPrefix(orderId) + by, JSON.stringify(doubt));
    else sessionStorage.removeItem(doubtPrefix(orderId) + by);
  } catch {
    // No storage: it is kept while the page stays open.
  }
}

/**
 * Whether a refusal proves that no refund was made: the backend's own
 * refund rules said no. Anything else (no answer, a server fault, a session
 * that ended, too many requests, a conflict) leaves the refund in doubt.
 */
export const provesNotMade = (error: unknown) =>
  // An operator closed the code and reason question: that try was not sent.
  // It says nothing about an earlier try of the same refund, which the
  // panel keeps in doubt.
  error instanceof NotSent ||
  (error instanceof ApiProblem &&
    error.status >= 400 &&
    error.status < 500 &&
    (error.code?.startsWith("REFUND_") === true ||
      (error.status === 400 && error.code === "VALIDATION_FAILED")));

/** Why a refund or its quote was refused, by the backend's code. */
export function refundProblem(error: unknown): string {
  const code = error instanceof ApiProblem ? error.code : undefined;
  switch (code) {
    case "REFUND_NEEDS_OWNER":
      return "This refund is above what a manager may give back. Ask an owner to make it.";
    case "REFUND_NOT_REFUNDABLE":
      return "Only an order paid by card can be refunded here. Cash goes back by hand.";
    case "REFUND_EXCEEDS_REMAINING":
      return "That is more than is left to refund on this order.";
    case "REFUND_ALREADY_REFUNDED":
      return "This order is already refunded in full.";
    case "REFUND_MORE_THAN_LEFT":
      return "Some of those items were already refunded. Check the items and choose again.";
    case "REFUND_NOTHING_LEFT":
      return "A discount already covered these items, so nothing is left to give back for them.";
    case "REFUND_NOT_ON_ORDER":
      return "One of those items is no longer on this order. Reload and choose again.";
    case "REFUND_NOTHING_SELECTED":
      return "Choose at least one item.";
    case "REFUND_NOT_WHOLE_CENTS":
      return "Enter an amount above zero, with at most two decimals.";
    case "REFUND_NOT_WHOLE_UNITS":
      return "Choose a whole number of each item.";
    case "PAYMENT_PROVIDER_FAILED":
      return "The payment provider did not answer. Nothing was refunded. Try again in a moment.";
    default:
      return problemText(error);
  }
}

export function refundStatus(refund: RefundResponse): {
  words: string;
  tone: "ok" | "warn" | "bad";
} {
  switch (refund.status) {
    case "SUCCEEDED":
      return {
        words: refund.kind === "DIFFERENCE" ? "Given back" : "Refunded",
        tone: "ok",
      };
    case "FAILED":
      return { words: "Failed", tone: "bad" };
    default:
      return { words: "Pending", tone: "warn" };
  }
}

export const refundKindWords = (refund: RefundResponse) =>
  refund.kind === "FULL"
    ? "Whole order"
    : refund.kind === "ITEMS"
      ? "Chosen items"
      : refund.kind === "DIFFERENCE"
        ? "Not a refund: the total already counts it"
        : "An amount";
