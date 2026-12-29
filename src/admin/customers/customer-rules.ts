import type {
  CustomerCountsResponse,
  CustomerOrderResponse,
  CustomerResponse,
  ListCustomersSegment,
  ListCustomersSort,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { problemText } from "../problems";

// The words of the customers list. Who is in a group, what a guest spent and
// what a manager may see are all the server's work; this only says them.

export type Segment = ListCustomersSegment;

/** The groups on the board, in its order, with where each one's count is. */
export const segments: readonly {
  value: Segment;
  label: string;
  count: keyof CustomerCountsResponse;
  /** Said when the group is empty. */
  none: string;
}[] = [
  {
    value: "ALL",
    label: "All",
    count: "all",
    none: "No guest has ordered yet.",
  },
  {
    value: "MEMBERS",
    label: "Members",
    count: "members",
    none: "No guest is in the rewards program yet.",
  },
  {
    value: "NEW_THIS_MONTH",
    label: "New this month",
    count: "newThisMonth",
    none: "No guest has placed a first order this month.",
  },
  {
    value: "REGULARS",
    label: "Regulars",
    count: "regulars",
    none: "No guest has ordered 3 times in the last six months.",
  },
  {
    value: "NOT_SEEN_LATELY",
    label: "Not seen in 60 days",
    count: "notSeenLately",
    none: "Every guest has ordered in the last 60 days.",
  },
];

export const segmentOf = (asked: string | undefined): Segment =>
  segments.find(({ value }) => value === asked)?.value ?? "ALL";

/** The columns the server sorts by: latest, highest or most first. */
export const sorts: readonly ListCustomersSort[] = [
  "LAST_ORDER",
  "SPENT",
  "ORDERS",
];
export const sortOf = (asked: string | undefined): ListCustomersSort =>
  sorts.find((value) => value === asked?.split(",")[0]) ?? "LAST_ORDER";

/** "2,318 guests have ordered from you" */
export function headline(all: number | undefined) {
  if (all === undefined) return "The guests who have ordered from you";
  if (all === 0) return "No guest has ordered yet";
  return all === 1
    ? "1 guest has ordered from you"
    : `${all.toLocaleString("en-US")} guests have ordered from you`;
}

/** "NA" for Noor Aziz; one letter for one name. */
export function initials(name: string | undefined) {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = words[0]?.[0] ?? "";
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : "";
  return `${first}${last}`.toUpperCase();
}

const dayIn = (instant: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);

/** "Today", "Yesterday", "Dec 19", "Dec 19, 2025": a day on the restaurant's clock. */
export function dayWords(
  instant: string | undefined,
  now: Date,
  timeZone: string,
) {
  if (!instant) return "";
  const date = new Date(instant);
  const day = dayIn(date, timeZone);
  if (day === dayIn(now, timeZone)) return "Today";
  if (day === dayIn(new Date(now.getTime() - 86_400_000), timeZone))
    return "Yesterday";
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    ...(day.slice(0, 4) === dayIn(now, timeZone).slice(0, 4)
      ? {}
      : { year: "numeric" }),
  }).format(date);
}

/** "Guest since March 2026" */
export function sinceWords(instant: string | undefined, timeZone: string) {
  if (!instant) return "";
  return `Guest since ${new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "long",
    year: "numeric",
  }).format(new Date(instant))}`;
}

/**
 * The tier column: a member's tier, "Member" for one with no tier, "Account"
 * for a guest who signed up but is not in the program, "Guest" for the rest.
 */
export function standing(customer: CustomerResponse): {
  words: string;
  kind: "tier" | "member" | "account" | "guest";
} {
  if (customer.loyalty?.tier)
    return { words: customer.loyalty.tier, kind: "tier" };
  if (customer.loyalty) return { words: "Member", kind: "member" };
  if (customer.userId) return { words: "Account", kind: "account" };
  return { words: "Guest", kind: "guest" };
}

export const orderStatusWords: Record<
  NonNullable<CustomerOrderResponse["status"]>,
  string
> = {
  PENDING: "Waiting for payment",
  CONFIRMED: "Confirmed",
  PREPARING: "Being made",
  READY_FOR_PICKUP: "Ready for pickup",
  READY: "Ready",
  OUT_FOR_DELIVERY: "Out for delivery",
  PICKED_UP: "Picked up",
  DELIVERED: "Delivered",
  SERVED: "Served",
  CANCELLED: "Cancelled",
};
/** An order that went the whole way needs no word for it. */
const done = new Set(["PICKED_UP", "DELIVERED", "SERVED"]);

/** "Dec 16 · Delivery · Part refund" */
export function orderWords(
  order: CustomerOrderResponse,
  now: Date,
  timeZone: string,
) {
  const refunded = Number(order.refunded ?? 0);
  return [
    dayWords(order.placedAt, now, timeZone),
    order.fulfillment === "DELIVERY" ? "Delivery" : "Pickup",
    ...(order.status && !done.has(order.status)
      ? [orderStatusWords[order.status]]
      : []),
    ...(refunded > 0
      ? [refunded >= Number(order.total ?? 0) ? "Refunded" : "Part refund"]
      : []),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** What a manager is told about what they see. */
export const managerNote =
  "You see the guests who ordered at your locations. Emails and phone numbers are partly hidden and addresses are not shown. Search finds a guest by their whole email or full phone number.";

/** The export holds at most this many rows. */
export const exportRows = 50_000;

/** What to tell the person when the backend refuses. */
export function customerProblem(error: unknown): string {
  if (error instanceof ApiProblem) {
    if (error.status === 404)
      return "This guest is not among the guests of your locations.";
    if (error.status === 409)
      return "This would leave the restaurant with no active owner, so it was not done.";
    if (error.status === 403)
      return "Your role does not allow this. Ask an owner.";
  }
  return problemText(error);
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * The guest named in the address, only if it is an id. The id becomes part
 * of a request's path, so nothing else is let through.
 */
export const guestIdOf = (asked: string | undefined) =>
  asked && uuid.test(asked) ? asked : undefined;
