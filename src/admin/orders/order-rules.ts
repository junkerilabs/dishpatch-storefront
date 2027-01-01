import type {
  OrderContact,
  OrderResponse,
  OrderStatusRequestStatus,
  OrderSummaryResponse,
  OrderTenderEntry,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { howPaid, paidWhere, serviceName } from "@/lib/how-paid";
import { formatMoney } from "@/lib/money";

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
  const forHere = order.fulfillment === "FOR_HERE";
  switch (stageOf(order)) {
    case "new":
      return { label: "Start preparing", to: "PREPARING" };
    case "preparing":
      return {
        label: "Mark ready",
        to: delivery || forHere ? "READY" : "READY_FOR_PICKUP",
      };
    case "ready":
      if (forHere) return { label: "Served", to: "SERVED" };
      return delivery
        ? { label: "Send out", to: "OUT_FOR_DELIVERY" }
        : { label: "Picked up", to: "PICKED_UP" };
    case "out":
      return { label: "Delivered", to: "DELIVERED" };
    default:
      return undefined;
  }
}

/**
 * Whether staff can move the order to another time: it was asked for one,
 * its card payment has gone through, and the kitchen has not started it.
 */
export const canChangeTime = (
  order: Pick<OrderSummaryResponse, "requestedTime" | "status" | "payment">,
) =>
  Boolean(order.requestedTime) && stageOf(order) === "new" && !isUnpaid(order);

export const changedByOther =
  "Someone else changed this order a moment ago. Nothing was changed.";

/**
 * Why the backend would not move an order to a time. `final` when no other
 * time would do either. Undefined for a failure that is not about the time.
 */
export function timeRefusal(
  error: unknown,
): { text: string; final: boolean } | undefined {
  if (!(error instanceof ApiProblem)) return undefined;
  if (error.status === 412) return { text: changedByOther, final: true };
  switch (error.code) {
    case "ORDER_RESCHEDULE_TOO_LATE":
      return {
        text: "The kitchen has started this order, or it was cancelled, so its time can no longer change.",
        final: true,
      };
    case "ORDER_NOT_SCHEDULED":
    case "ORDER_NOT_PAID":
      return { text: "This order’s time cannot change now.", final: true };
    case "REQUESTED_TIME_TOO_SOON":
    case "REQUESTED_TIME_TOO_FAR_AHEAD":
    case "REQUESTED_TIME_NOT_AVAILABLE":
      return {
        text: "That time is no longer offered. Choose another.",
        final: false,
      };
    case "CATERING_DAY_FULL":
      return {
        text: "That day has all the catering orders it can take. Choose another day.",
        final: false,
      };
    case "LOCATION_CLOSED":
      return {
        text: "Online orders are switched off for this location, so no order can move to another time.",
        final: false,
      };
    case "SCHEDULED_ORDERS_NOT_OFFERED":
    case "CATERING_NOT_OFFERED":
      return {
        text: "This location no longer takes orders for later, so no order can move to another time.",
        final: false,
      };
    default:
      return undefined;
  }
}

/**
 * A step that takes the order off the list for good. An order never moves
 * back, so the kitchen's tablet asks before these.
 */
export const isLastStep = (step: Step) =>
  step.to === "PICKED_UP" || step.to === "DELIVERED" || step.to === "SERVED";

/**
 * Whether a guest's note speaks of an allergy. The backend has no field for
 * one, so a guest can only write it in a note.
 */
export const mentionsAllergy = (note: string | undefined) =>
  /allerg|anaphyla|intoleran|c(o)?eliac|epi-?pen/i.test(note ?? "");

const placed = (order: OrderSummaryResponse) =>
  Date.parse(order.placedAt ?? "") || 0;

/**
 * When the kitchen should start an order that was asked for a set time: the
 * backend's `kitchenAt`, or the asked-for time itself where it sends none.
 * Undefined for an order for as soon as possible.
 */
export function startsAt(
  order: Pick<OrderSummaryResponse, "requestedTime" | "kitchenAt">,
): number | undefined {
  if (!order.requestedTime) return undefined;
  const at = Date.parse(order.kitchenAt ?? order.requestedTime);
  return Number.isNaN(at) ? undefined : at;
}

/** An order for a set time that the kitchen need not start yet. */
export function isLater(
  order: Pick<OrderSummaryResponse, "requestedTime" | "kitchenAt">,
  now: number,
) {
  const at = startsAt(order);
  return at !== undefined && at > now;
}

/**
 * New orders first, then the longest wait. Orders for later come last, the
 * soonest to start first.
 */
export function sortOpen(
  orders: readonly OrderSummaryResponse[],
  now = Date.now(),
) {
  return orders
    .filter((order) => stageOf(order))
    .sort(
      (a, b) =>
        Number(isLater(a, now)) - Number(isLater(b, now)) ||
        (isLater(a, now)
          ? (startsAt(a) ?? 0) - (startsAt(b) ?? 0)
          : Number(stageOf(b) === "new") - Number(stageOf(a) === "new")) ||
        placed(a) - placed(b),
    );
}

/** The rows for now, then the rows for later, each in the order given. */
export function nowThenLater<T extends OrderSummaryResponse>(
  rows: readonly T[],
  now: number,
) {
  const later = rows.filter((order) => isLater(order, now));
  return {
    rows: [...rows.filter((order) => !isLater(order, now)), ...later],
    laterFrom: rows.length - later.length,
    later: later.length,
  };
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

/** What is read of an order's payment. See `howPaid` for why it is any text. */
type Paid = Pick<OrderSummaryResponse, "payment" | "balance" | "channel"> & {
  paymentMethod?: string;
};

/** Whether an amount is there and not zero. */
const some = (amount: string | undefined) => Number(amount ?? 0) > 0;

const paidWords = {
  card: "Paid",
  cash: "Paid in cash",
  till: "Paid in cash at the till",
  parts: "Paid in several payments",
  elsewhere: "Paid",
  other: "Paid",
} as const;

/** How the order is paid, in the words on the board. */
export function paymentWords(order: OrderSummaryResponse) {
  // The place that made it takes the money, so nobody is asked for it here.
  if (howPaid(order) === "elsewhere")
    return order.payment === "PAID"
      ? `Paid ${paidWhere(order.channel)}`
      : `Not paid yet ${paidWhere(order.channel)}`;
  const { balance, currency } = order;
  // Only until staff settle it at a till.
  if (some(balance?.giveBack))
    return `Paid, ${formatMoney({ amount: balance?.giveBack, currency })} to give back`;
  if (order.payment === "CASH_DUE" && some(balance?.paid))
    return `Partly paid, ${formatMoney({ amount: balance?.due, currency })} left`;
  switch (order.payment) {
    case "PAID": {
      const { paymentMethod }: Paid = order;
      if (paymentMethod === "CARD_AT_TILL") return "Paid by card at the till";
      if (paymentMethod === "GIFT_CARD") return "Paid with a gift card";
      if (order.customTenderName) return `Paid with ${order.customTenderName}`;
      const service = serviceName(paymentMethod);
      return service ? `Paid by ${service}` : paidWords[howPaid(order)];
    }
    case "CASH_DUE":
      return order.fulfillment === "DELIVERY"
        ? "Cash on delivery"
        : order.fulfillment === "FOR_HERE"
          ? "Pay at the till"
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

const tenderWords: Readonly<Record<string, string>> = {
  CASH: "Cash",
  CARD: "Card",
  CARD_READER: "Card reader",
  GIFT_CARD: "Gift card",
};

/** What a till took or gave back, such as "Card 4242, $4.00 tip". */
export function tenderName(
  entry: OrderTenderEntry,
  money: (amount: string | undefined) => string,
) {
  const { type, reference, correctedFrom } = entry;
  const named = (way: string | undefined) =>
    tenderWords[way ?? ""] ?? serviceName(way) ?? "Other";
  return [
    [
      entry.kind === "REFUND"
        ? entry.difference
          ? "Given back, "
          : "Refund, "
        : "",
      entry.tenderName ?? named(type),
      reference ? ` ${reference}` : "",
    ].join(""),
    entry.giftCardLeft ? `${money(entry.giftCardLeft)} left on it` : "",
    some(entry.tip) ? `${money(entry.tip)} tip` : "",
    correctedFrom ? `first recorded as ${named(correctedFrom)}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

export const fulfillmentWords = (order: OrderSummaryResponse) =>
  order.fulfillment === "DELIVERY"
    ? "Delivery"
    : order.fulfillment === "PICKUP"
      ? "Pickup"
      : order.fulfillment === "FOR_HERE"
        ? order.table?.name
          ? tableLabel(order.table.name)
          : "For here"
        : "Other";

/** "Table 7" for a table called 7, and "Booth 2" as it is. */
export const tableLabel = (name: string) =>
  /^\d/.test(name) ? `Table ${name}` : name;

/** What to call the places outside that orders are copied from (KAN-434). */
const outside: Readonly<Record<string, string>> = {
  DOORDASH: "DoorDash",
  GRUBHUB: "Grubhub",
  OTHER_WEBSITE: "the other website",
  OTHER_TILL: "the other till",
};
const outsideName = ({ channel }: Pick<OrderSummaryResponse, "channel">) =>
  outside[channel ?? ""];

/**
 * Where an order came from, when that is not the restaurant's website: its
 * own app, its till, or a place outside with the number the order has there.
 * The website is where orders come from as a rule, so it goes without saying.
 */
export function sourceWords(
  order: Pick<OrderSummaryResponse, "channel" | "externalNumber">,
) {
  const place = outsideName(order);
  if (place)
    return order.externalNumber
      ? `From ${place}, #${order.externalNumber}`
      : `From ${place}`;
  switch (order.channel) {
    case "APP":
      return "From the app";
    case "TILL":
      return "From the till";
    default:
      return undefined;
  }
}

/** The first line of an order's history: who placed it, and where. */
export function placedWords(order: Pick<OrderResponse, "channel">) {
  switch (order.channel) {
    case "APP":
      return "Placed by the guest in the app";
    case "TILL":
      return "Taken at the till";
    case "OTHER_TILL":
      return "Taken at the other till";
    default: {
      const place = outsideName(order);
      return place ? `Placed on ${place}` : "Placed by the guest";
    }
  }
}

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

/** Every status in the kitchen's words, for an order's own page. */
export function statusWords(status: string | undefined) {
  const stage = stageOf({ status } as OrderSummaryResponse);
  if (stage) return stageNames[stage];
  switch (status) {
    case "PICKED_UP":
      return "Picked up";
    case "DELIVERED":
      return "Delivered";
    case "SERVED":
      return "Served";
    case "CANCELLED":
      return "Cancelled";
    default:
      return "Other";
  }
}

export const isFinished = (status: string | undefined) =>
  status === "PICKED_UP" ||
  status === "DELIVERED" ||
  status === "SERVED" ||
  status === "CANCELLED";

/**
 * An order whose card payment went through. Cancelling it gives money back,
 * so the backend leaves that to managers and owners.
 */
export const holdsCardPayment = (
  order: Pick<OrderSummaryResponse, "payment" | "paymentMethod">,
) =>
  order.paymentMethod === "ONLINE" &&
  (order.payment === "PAID" || order.payment === "PARTIALLY_REFUNDED");

/**
 * Why an order can't be cancelled yet: a till still has its cash, or several
 * payments for it, all or part of them. The backend cancels it only once all
 * of that went back.
 */
export function tillMoneyFirst(order: Paid) {
  const paid =
    order.payment === "PAID" || order.payment === "PARTIALLY_REFUNDED";
  if (some(order.balance?.paid) || (paid && howPaid(order) === "parts"))
    return "This order was paid at the till in parts. It can be cancelled once a manager or an owner has given each payment back there.";
  return paid && howPaid(order) === "till"
    ? "This order was paid in cash at the till. It can be cancelled once a manager or an owner has given all of the cash back there."
    : undefined;
}

/**
 * What cancelling does to the money, said before the order is cancelled.
 * The backend closes an open card payment and refunds one that arrived.
 */
export function cancelMoneyWords(order: Paid, total: string) {
  // It can be paid at the till while the question is open.
  const first = tillMoneyFirst(order);
  if (first) return first;
  if (howPaid(order) === "elsewhere") {
    const where = paidWhere(order.channel);
    return order.payment === "PAID"
      ? `The guest paid ${where}, so cancelling here gives no money back. Cancel or refund it there too.`
      : `The guest pays ${where}, so there is nothing to refund here. Cancel it there too.`;
  }
  switch (order.payment) {
    case "PAID":
    case "PARTIALLY_REFUNDED":
      if (howPaid(order) !== "card") return ifPaidOnline;
      return `The guest paid online. What is left of ${total} goes back to their card by itself. It can take a few days to show on their statement.`;
    case "AWAITING_CARD_PAYMENT":
      return "The guest has not paid yet. The card payment is closed, so it can no longer be made.";
    case "CASH_DUE":
      return "Nothing was paid online, so there is nothing to refund.";
    case "REFUNDED":
      return "This order is already refunded in full.";
    default:
      return ifPaidOnline;
  }
}
const ifPaidOnline =
  "If the guest paid online, the payment goes back to their card by itself.";

/** Why a finished order has no cancel button. */
export function cannotCancelWords(
  order: Pick<OrderSummaryResponse, "status"> & Omit<Paid, "payment">,
) {
  if (order.status === "CANCELLED") return "This order is already cancelled.";
  const paid = howPaid(order);
  return `This order is finished, so it can no longer be cancelled.${
    paid === "elsewhere"
      ? ` It was paid ${paidWhere(order.channel)}, so money goes back there.`
      : giveBackWords[paid]
  }`;
}
const giveBackWords = {
  card: " To give money back, use a refund.",
  cash: " It was paid in cash, so give money back by hand.",
  till: " It was paid in cash at the till, so money goes back there.",
  parts:
    " It was paid in several payments at the till, so each goes back there.",
  other: "",
} as const;

/** How a print ended, in plain words. No outcome yet means it is waiting. */
export function printOutcomeWords(outcome: string | undefined) {
  switch (outcome) {
    case "PRINTED":
      return { tone: "ok" as const, words: "Printed" };
    case "RECEIVED_NOT_PRINTED":
      return {
        tone: "bad" as const,
        words: "Reached the printer, but did not print",
      };
    case "TIMED_OUT":
      return {
        tone: "bad" as const,
        words: "The printer did not answer in time",
      };
    case "NOT_RECEIVED":
      return { tone: "bad" as const, words: "Never reached the printer" };
    case "EXPIRED":
      return {
        tone: "bad" as const,
        words: "Waited too long for the printer and was dropped",
      };
    case "DISCARDED":
      return { tone: "warn" as const, words: "Discarded" };
    case undefined:
      return { tone: "info" as const, words: "Waiting for the printer" };
    default:
      return { tone: "plain" as const, words: "Other" };
  }
}

export const printDocumentWords = (document: string | undefined) =>
  document === "KITCHEN_TICKET"
    ? "Kitchen ticket"
    : document === "CUSTOMER_RECEIPT"
      ? "Receipt"
      : document === "TEST_PAGE"
        ? "Test page"
        : "Other";

/**
 * A status in an order's history. The list calls a waiting and a confirmed
 * order both "New"; the history tells them apart.
 */
export const historyWords = (status: string | undefined) =>
  status === "PENDING"
    ? "Received"
    : status === "CONFIRMED"
      ? "Confirmed"
      : statusWords(status);

/** What an order without a name shows. */
export const NO_NAME = "Guest";
/** What it shows when the customer has deleted their account. */
export const DELETED = "Account deleted";

/**
 * Who ordered, by name. The backend names a signed-in customer in
 * `customerName` and a guest in both. Staff need no name at a till, and a
 * place outside may send none: then it is what staff call the order by, or a
 * guest. The website and the app always take a name, so an order of theirs
 * without one is of a customer who has since deleted their account.
 */
export function orderName(
  order: Pick<
    OrderSummaryResponse,
    "customerName" | "guestName" | "channel" | "label"
  >,
) {
  const online = order.channel === "WEBSITE" || order.channel === "APP";
  return (
    order.customerName?.trim() ||
    order.guestName?.trim() ||
    order.label?.trim() ||
    (online ? DELETED : NO_NAME)
  );
}

/**
 * Whether the customer has deleted their account since. The backend then
 * leaves out how to reach them, but not that they were signed in, or puts
 * words in place of a guest's details. A guest who gave none has none.
 */
export const isDeleted = (
  order: Pick<OrderResponse, "customer" | "customerId" | "guest">,
) =>
  !order.customer &&
  Boolean(order.customerId || Object.values(order.guest ?? {}).some(Boolean));

/** How to reach whoever ordered, signed in or guest. */
export function orderContact(
  order: Pick<OrderResponse, "customer">,
): OrderContact | undefined {
  const contact = order.customer;
  if (!contact) return undefined;
  return contact.name || contact.phone || contact.email ? contact : undefined;
}
