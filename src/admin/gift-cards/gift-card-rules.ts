import type {
  GiftCardMove,
  GiftCardPurchaseResponse,
  GiftCardReportResponse,
  GiftCardResponse,
  GiftCardSum,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { formatMoney } from "@/lib/money";
import { problemText } from "../problems";

/** Which cards the list shows. */
export type View = "all" | "blocked";

/** The card a person asked for in the address, if it can be one. */
export const isCardId = (id: string) =>
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

/** How a card stands: what its chip says, and what goes with it. */
export function standing({ blocked, replacedBy, balance }: GiftCardResponse): {
  words: string;
  tone: "ok" | "bad" | "plain";
} {
  if (replacedBy) return { words: "Replaced", tone: "plain" };
  if (blocked) return { words: "Blocked", tone: "bad" };
  return Number(balance) > 0
    ? { words: "Open", tone: "ok" }
    : { words: "Used up", tone: "plain" };
}

const moves: Readonly<Record<string, string>> = {
  SOLD: "Sold",
  ADDED: "Money added",
  SPENT: "Paid an order",
  PUT_BACK: "Refund put back on it",
  PAID_OUT: "Given back to the guest",
  MOVED_IN: "Moved here from a lost card",
  MOVED_OUT: "Moved to the card that replaced it",
};

const ways: Readonly<Record<string, string>> = {
  CASH: "in cash",
  CARD: "by card",
  ONLINE: "on the website",
};

/** What happened to a card, such as "Sold, in cash". */
export const moveWords = ({ kind, way }: GiftCardMove) =>
  [moves[kind ?? ""] ?? "Changed", ways[way ?? ""] ?? ""]
    .filter(Boolean)
    .join(", ");

/** What can go back to the card that paid: what is left, at most its price. */
export const goesBack = (
  { balance }: GiftCardResponse,
  { refundable }: GiftCardPurchaseResponse,
) => (Number(balance) < Number(refundable) ? balance : refundable);

const sumWords = ({ count = 0 }: GiftCardSum, one: string, many: string) =>
  `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

/** The report's numbers, each with what it counts. */
export function reportStats({
  currency,
  sold = {},
  added = {},
  spent = {},
  putBack = {},
  paidOut = {},
  open = {},
}: GiftCardReportResponse) {
  const money = ({ amount = "0.00" }: GiftCardSum) =>
    formatMoney({ amount: amount.replace("-", ""), currency });
  return [
    {
      label: "Cards sold",
      value: money(sold),
      note: sumWords(sold, "card", "cards"),
    },
    {
      label: "Added later",
      value: money(added),
      note: sumWords(added, "time", "times"),
    },
    {
      label: "Used on orders",
      value: money(spent),
      note: sumWords(spent, "payment", "payments"),
    },
    {
      label: "Given back",
      value: money(paidOut),
      note: `As money, and ${money(putBack)} put back on cards by refunds`,
    },
    {
      label: "Still open now",
      value: money(open),
      note: `On ${sumWords(open, "card", "cards")}, at all locations`,
    },
  ];
}

/** What a refusal means here. */
export function giftCardProblem(error: unknown): string {
  if (error instanceof ApiProblem) {
    if (error.code === "GIFT_CARD_BLOCKED")
      return "Another card took this one's place already.";
    if (error.code === "GIFT_CARD_EMPTY")
      return "Nothing is left on this card, so there is nothing to move or to give back.";
    if (error.code === "REFUND_NEEDS_OWNER")
      return "Only an owner can give back this much.";
  }
  return problemText(error);
}
