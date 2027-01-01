import { describe, expect, it } from "vitest";
import type { OrderSummaryResponse } from "@/api/generated/model";
import {
  ago,
  fulfillmentWords,
  heldRows,
  isLastStep,
  isLater,
  mentionsAllergy,
  nextStep,
  nowThenLater,
  orderContact,
  orderName,
  paymentWords,
  placedWords,
  sortOpen,
  sourceWords,
  stageOf,
  startsAt,
} from "./order-rules";

const order = (over: Partial<OrderSummaryResponse>): OrderSummaryResponse => ({
  id: "o",
  status: "CONFIRMED",
  fulfillment: "PICKUP",
  payment: "PAID",
  placedAt: "2026-12-25T18:00:00Z",
  ...over,
});

describe("where an order is", () => {
  it("shows an accepted order and one waiting to be accepted both as New", () => {
    expect(stageOf(order({ status: "CONFIRMED" }))).toBe("new");
    expect(stageOf(order({ status: "PENDING" }))).toBe("new");
  });

  it("leaves finished and unknown orders out of the open list", () => {
    for (const status of ["PICKED_UP", "DELIVERED", "CANCELLED"] as const)
      expect(stageOf(order({ status }))).toBeUndefined();
    expect(
      stageOf(order({ status: "SOMETHING_NEW" as never })),
    ).toBeUndefined();
  });
});

describe("the next step", () => {
  it("has no Accept or Decline: a new order starts preparing", () => {
    expect(nextStep(order({ status: "CONFIRMED" }))).toEqual({
      label: "Start preparing",
      to: "PREPARING",
    });
    expect(nextStep(order({ status: "PENDING" }))).toEqual({
      label: "Start preparing",
      to: "PREPARING",
    });
  });

  it("follows pickup to the counter", () => {
    expect(nextStep(order({ status: "PREPARING" }))).toEqual({
      label: "Mark ready",
      to: "READY_FOR_PICKUP",
    });
    expect(nextStep(order({ status: "READY_FOR_PICKUP" }))).toEqual({
      label: "Picked up",
      to: "PICKED_UP",
    });
  });

  it("follows delivery to the door", () => {
    const delivery = { fulfillment: "DELIVERY" } as const;
    expect(nextStep(order({ ...delivery, status: "PREPARING" }))).toEqual({
      label: "Mark ready",
      to: "READY",
    });
    expect(nextStep(order({ ...delivery, status: "READY" }))).toEqual({
      label: "Send out",
      to: "OUT_FOR_DELIVERY",
    });
    expect(
      nextStep(order({ ...delivery, status: "OUT_FOR_DELIVERY" })),
    ).toEqual({ label: "Delivered", to: "DELIVERED" });
  });

  it("follows an order to eat in to the table", () => {
    const forHere = { fulfillment: "FOR_HERE", channel: "TILL" } as const;
    expect(nextStep(order({ ...forHere, status: "PREPARING" }))).toEqual({
      label: "Mark ready",
      to: "READY",
    });
    const served = { label: "Served", to: "SERVED" } as const;
    expect(nextStep(order({ ...forHere, status: "READY" }))).toEqual(served);
    expect(isLastStep(served)).toBe(true);
    expect(isFinished("SERVED")).toBe(true);
    expect(statusWords("SERVED")).toBe("Served");
    expect(fulfillmentWords(forHere)).toBe("For here");
    expect(fulfillmentWords({ ...forHere, table: { name: "7" } })).toBe(
      "Table 7",
    );
    expect(fulfillmentWords({ ...forHere, table: { name: "Booth 2" } })).toBe(
      "Booth 2",
    );
    expect(paymentWords({ ...forHere, payment: "CASH_DUE" })).toBe(
      "Pay at the till",
    );
  });

  it("offers nothing for an unpaid online order, or a finished one", () => {
    expect(
      nextStep(order({ payment: "AWAITING_CARD_PAYMENT" })),
    ).toBeUndefined();
    expect(nextStep(order({ status: "DELIVERED" }))).toBeUndefined();
  });

  it("lets a cash order go ahead", () => {
    expect(nextStep(order({ payment: "CASH_DUE" }))?.to).toBe("PREPARING");
  });
});

describe("the kitchen's tablet", () => {
  it("asks before the steps that take an order off the list, and no others", () => {
    const last = (over: Partial<OrderSummaryResponse>) => {
      const step = nextStep(order(over));
      return step ? isLastStep(step) : undefined;
    };
    expect(last({ status: "CONFIRMED" })).toBe(false);
    expect(last({ status: "PREPARING" })).toBe(false);
    expect(last({ status: "READY_FOR_PICKUP" })).toBe(true);
    expect(last({ status: "READY", fulfillment: "DELIVERY" })).toBe(false);
    expect(last({ status: "OUT_FOR_DELIVERY", fulfillment: "DELIVERY" })).toBe(
      true,
    );
  });

  it("hears an allergy in a guest's note", () => {
    expect(mentionsAllergy("Peanut ALLERGY, please be careful")).toBe(true);
    expect(mentionsAllergy("I am allergic to shellfish")).toBe(true);
    expect(mentionsAllergy("coeliac")).toBe(true);
    expect(mentionsAllergy("lactose intolerant")).toBe(true);
    expect(mentionsAllergy("No peanuts, please")).toBe(false);
    expect(mentionsAllergy(undefined)).toBe(false);
  });
});

describe("the order of rows", () => {
  it("puts new orders first, then the longest wait", () => {
    const rows = sortOpen([
      order({
        id: "prep-late",
        status: "PREPARING",
        placedAt: "2026-12-25T17:40:00Z",
      }),
      order({ id: "new-recent", placedAt: "2026-12-25T18:05:00Z" }),
      order({ id: "ready", status: "READY", placedAt: "2026-12-25T17:45:00Z" }),
      order({
        id: "new-older",
        status: "PENDING",
        placedAt: "2026-12-25T18:01:00Z",
      }),
      order({ id: "done", status: "DELIVERED" }),
      order({
        id: "prep-early",
        status: "PREPARING",
        placedAt: "2026-12-25T17:30:00Z",
      }),
    ]);
    expect(rows.map((row) => row.id)).toEqual([
      "new-older",
      "new-recent",
      "prep-early",
      "prep-late",
      "ready",
    ]);
  });
});

describe("the words on a row", () => {
  const now = Date.parse("2026-12-25T18:00:00Z");
  it("say how long ago", () => {
    expect(ago("2026-12-25T17:59:40Z", now)).toBe("Just now");
    expect(ago("2026-12-25T17:51:00Z", now)).toBe("9 min ago");
    expect(ago("2026-12-25T16:55:00Z", now)).toBe("1 hr 5 min ago");
    expect(ago("2026-12-25T17:00:00Z", now)).toBe("1 hr ago");
    expect(ago(undefined, now)).toBe("");
  });

  it("say how it is paid", () => {
    expect(paymentWords(order({}))).toBe("Paid");
    expect(paymentWords(order({ payment: "CASH_DUE" }))).toBe("Pay at pickup");
    expect(
      paymentWords(order({ payment: "CASH_DUE", fulfillment: "DELIVERY" })),
    ).toBe("Cash on delivery");
    expect(paymentWords(order({ payment: "AWAITING_CARD_PAYMENT" }))).toBe(
      "Not paid yet",
    );
  });

  it("tell a finished cash order from a card payment", () => {
    expect(
      paymentWords(
        order({ status: "PICKED_UP", paymentMethod: "CASH_ON_PICKUP" }),
      ),
    ).toBe("Paid in cash");
    expect(
      paymentWords(
        order({
          status: "DELIVERED",
          fulfillment: "DELIVERY",
          paymentMethod: "CASH_ON_DELIVERY",
        }),
      ),
    ).toBe("Paid in cash");
    expect(paymentWords(order({ paymentMethod: "ONLINE" }))).toBe("Paid");
    // The backend sends these before they are in our API file.
    for (const [paymentMethod, words] of [
      ["CARD_AT_TILL", "Paid by card at the till"],
      ["GRUBHUB", "Paid by Grubhub"],
      ["DOORDASH", "Paid by DoorDash"],
      ["UBER_EATS", "Paid by Uber Eats"],
    ])
      expect(
        paymentWords(order({ paymentMethod: paymentMethod as never })),
      ).toBe(words);
    expect(
      paymentWords(
        order({
          paymentMethod: "CUSTOM_TENDER",
          customTenderName: "House voucher",
        }),
      ),
    ).toBe("Paid with House voucher");
    // Before it is handed over, cash is still to come.
    expect(
      paymentWords(
        order({ payment: "CASH_DUE", paymentMethod: "CASH_ON_PICKUP" }),
      ),
    ).toBe("Pay at pickup");
    expect(
      paymentWords(
        order({
          payment: "CASH_DUE",
          fulfillment: "DELIVERY",
          paymentMethod: "CASH_ON_DELIVERY",
        }),
      ),
    ).toBe("Cash on delivery");
  });
});

describe("an order made and paid elsewhere", () => {
  const at = (channel: string, payment = "PAID") =>
    order({
      channel: channel as never,
      payment: payment as never,
      paymentMethod: "ELSEWHERE",
    });

  it("says who was paid", () => {
    expect(paymentWords(at("DOORDASH"))).toBe("Paid on DoorDash");
    expect(paymentWords(at("GRUBHUB"))).toBe("Paid on Grubhub");
    expect(paymentWords(at("OTHER_WEBSITE"))).toBe("Paid on the other website");
    expect(paymentWords(at("OTHER_TILL"))).toBe("Paid at the other till");
    // A place that is not in our API file yet.
    expect(paymentWords(at("A_PLACE_ADDED_LATER"))).toBe("Paid elsewhere");
  });

  it("asks nobody for the money here while it is not paid", () => {
    expect(paymentWords(at("OTHER_TILL", "CASH_DUE"))).toBe(
      "Not paid yet at the other till",
    );
  });

  it("says that the money does not go back from here", () => {
    expect(cancelMoneyWords(at("DOORDASH"), "$12.50")).toBe(
      "The guest paid on DoorDash, so cancelling here gives no money back. Cancel or refund it there too.",
    );
    expect(cancelMoneyWords(at("OTHER_TILL", "CASH_DUE"), "$12.50")).toBe(
      "The guest pays at the other till, so there is nothing to refund here. Cancel it there too.",
    );
    expect(
      cannotCancelWords({ ...at("GRUBHUB"), status: "PICKED_UP" }),
    ).toMatch(/It was paid on Grubhub, so money goes back there\.$/);
  });
});

describe("an order paid in cash at the till", () => {
  // The backend sends this way of paying before it is in our API file.
  const till = "CASH_AT_TILL" as never;
  const later = "A_WAY_ADDED_LATER" as never;

  it("says so, and a way of paying added later is just paid", () => {
    expect(paymentWords(order({ paymentMethod: till }))).toBe(
      "Paid in cash at the till",
    );
    expect(paymentWords(order({ paymentMethod: later }))).toBe("Paid");
  });

  it("holds the till's cash until all of it went back", () => {
    const holds = (payment: OrderSummaryResponse["payment"]) =>
      tillMoneyFirst({ payment, paymentMethod: till });
    expect(holds("PAID")).toMatch(/given all of the cash back/);
    expect(holds("PARTIALLY_REFUNDED")).toBe(holds("PAID"));
    expect(holds("REFUNDED")).toBeUndefined();
    for (const paymentMethod of ["ONLINE", "CASH_ON_PICKUP", undefined])
      expect(
        tillMoneyFirst({ payment: "PAID", paymentMethod }),
      ).toBeUndefined();
  });

  it("never says that a cancel sends its money to a card", () => {
    for (const payment of ["PAID", "PARTIALLY_REFUNDED"] as const) {
      const first = tillMoneyFirst({ payment, paymentMethod: till });
      expect(cancelMoneyWords({ payment, paymentMethod: till }, "$12.50")).toBe(
        first,
      );
      expect(first).not.toMatch(/card|online/);
      expect(
        cancelMoneyWords({ payment, paymentMethod: later }, "$12.50"),
      ).toBe(
        "If the guest paid online, the payment goes back to their card by itself.",
      );
    }
    expect(
      cancelMoneyWords({ payment: "REFUNDED", paymentMethod: till }, "$12.50"),
    ).toMatch(/already refunded in full/);
  });

  it("sends staff to the till for a finished order, not to a refund", () => {
    const words = (paymentMethod: string) =>
      cannotCancelWords({ status: "PICKED_UP", paymentMethod });
    expect(words(till)).toMatch(/cash at the till, so money goes back there/);
    expect(words(till)).not.toMatch(/refund/);
    expect(words(later)).toBe(
      "This order is finished, so it can no longer be cancelled.",
    );
  });
});

describe("an order paid in parts at the till", () => {
  const split = { paymentMethod: "SPLIT", currency: "USD" } as const;

  it("says what is left to pay, or to give back", () => {
    const words = (paid: string, due: string, giveBack = "0.00") =>
      paymentWords(
        order({
          ...split,
          payment: Number(due) > 0 ? "CASH_DUE" : "PAID",
          balance: { paid, due, giveBack },
        }),
      );
    expect(words("5.25", "5.25")).toBe("Partly paid, $5.25 left");
    expect(words("10.50", "0.00", "3.50")).toBe("Paid, $3.50 to give back");
    expect(words("0.00", "10.50")).toBe("Pay at pickup");
    expect(paymentWords(order({ ...split, payment: "PAID" }))).toBe(
      "Paid in several payments",
    );
  });

  it("can be cancelled once each payment went back", () => {
    const part = { payment: "CASH_DUE", balance: { paid: "5.25" } } as const;
    expect(tillMoneyFirst(part)).toMatch(/given each payment back/);
    expect(tillMoneyFirst({ ...split, payment: "PAID" })).toBe(
      tillMoneyFirst(part),
    );
    expect(cancelMoneyWords(part, "$10.50")).toBe(tillMoneyFirst(part));
    expect(tillMoneyFirst({ ...split, payment: "REFUNDED" })).toBeUndefined();
    expect(
      cannotCancelWords({ status: "PICKED_UP", paymentMethod: "SPLIT" }),
    ).toMatch(/each goes back there/);
  });

  it("names each payment", () => {
    const name = (entry: Parameters<typeof tenderName>[0]) =>
      tenderName(entry, (amount) => `$${amount}`);
    expect(name({ kind: "PAYMENT", type: "CASH", tip: "0.00" })).toBe("Cash");
    expect(
      name({ kind: "PAYMENT", type: "CARD", reference: "4242", tip: "4.00" }),
    ).toBe("Card 4242, $4.00 tip");
    expect(
      name({ kind: "PAYMENT", type: "CARD_READER", reference: "Visa 4242" }),
    ).toBe("Card reader Visa 4242");
    expect(
      name({ kind: "PAYMENT", type: "CASH", correctedFrom: "UBER_EATS" }),
    ).toBe("Cash, first recorded as Uber Eats");
    expect(
      name({
        kind: "REFUND",
        type: "CUSTOM_TENDER",
        tenderName: "House voucher",
      }),
    ).toBe("Refund, House voucher");
    expect(name({ kind: "REFUND", type: "CASH", difference: true })).toBe(
      "Given back, Cash",
    );
  });
});

describe("while a finger is on the list", () => {
  it("keeps every row in its place, with its newest details, and counts arrivals", () => {
    const shown = [order({ id: "a" }), order({ id: "b" }), order({ id: "c" })];
    const latest = [
      order({ id: "new" }),
      order({ id: "c", status: "PREPARING" }),
      order({ id: "a" }),
      // "b" was finished by someone else and is no longer open.
    ];
    const held = heldRows(shown, latest);
    expect(held.rows.map((row) => row.id)).toEqual(["a", "b", "c"]);
    expect(held.rows[2].status).toBe("PREPARING");
    expect(held.waiting).toBe(1);
  });
});

import {
  cancelMoneyWords,
  cannotCancelWords,
  historyWords,
  isDeleted,
  isFinished,
  printDocumentWords,
  printOutcomeWords,
  statusWords,
  tenderName,
  tillMoneyFirst,
} from "./order-rules";

describe("one order's page", () => {
  it("names every status, and an unknown one is Other", () => {
    expect(
      [
        "PENDING",
        "CONFIRMED",
        "PREPARING",
        "READY_FOR_PICKUP",
        "READY",
        "OUT_FOR_DELIVERY",
        "PICKED_UP",
        "DELIVERED",
        "CANCELLED",
        "A_STATUS_ADDED_LATER",
        undefined,
      ].map(statusWords),
    ).toEqual([
      "New",
      "New",
      "Preparing",
      "Ready",
      "Ready",
      "Out for delivery",
      "Picked up",
      "Delivered",
      "Cancelled",
      "Other",
      "Other",
    ]);
  });

  it("a finished order cannot be cancelled, and says why", () => {
    expect(["PICKED_UP", "DELIVERED", "CANCELLED"].every(isFinished)).toBe(
      true,
    );
    expect(["PENDING", "PREPARING", "READY"].some(isFinished)).toBe(false);
    expect(cannotCancelWords({ status: "CANCELLED" })).toBe(
      "This order is already cancelled.",
    );
    expect(cannotCancelWords({ status: "PICKED_UP" })).toMatch(/use a refund/);
    expect(
      cannotCancelWords({ status: "DELIVERED", paymentMethod: "ONLINE" }),
    ).toMatch(/use a refund/);
  });

  it("does not send staff to a refund for a finished order paid in cash", () => {
    for (const [status, paymentMethod] of [
      ["PICKED_UP", "CASH_ON_PICKUP"],
      ["DELIVERED", "CASH_ON_DELIVERY"],
    ] as const) {
      const words = cannotCancelWords({ status, paymentMethod });
      expect(words).toMatch(/paid in cash, so give money back by hand/);
      expect(words).not.toMatch(/refund/);
    }
    expect(
      cannotCancelWords({
        status: "CANCELLED",
        paymentMethod: "CASH_ON_PICKUP",
      }),
    ).toBe("This order is already cancelled.");
  });

  it("says what a cancel does to the money for each way of paying", () => {
    expect(cancelMoneyWords({ payment: "PAID" }, "$12.50")).toMatch(
      /What is left of \$12.50 goes back to their card/,
    );
    expect(
      cancelMoneyWords({ payment: "AWAITING_CARD_PAYMENT" }, "$1"),
    ).toMatch(/has not paid yet/);
    expect(cancelMoneyWords({ payment: "CASH_DUE" }, "$1")).toMatch(
      /nothing to refund/,
    );
    expect(cancelMoneyWords({ payment: "REFUNDED" }, "$1")).toMatch(
      /already refunded/,
    );
  });

  it("tells received from confirmed in the history", () => {
    expect(["PENDING", "CONFIRMED", "PREPARING"].map(historyWords)).toEqual([
      "Received",
      "Confirmed",
      "Preparing",
    ]);
  });

  it("says how a print ended", () => {
    expect(printOutcomeWords("PRINTED")).toEqual({
      tone: "ok",
      words: "Printed",
    });
    expect(printOutcomeWords(undefined).words).toBe("Waiting for the printer");
    for (const outcome of [
      "RECEIVED_NOT_PRINTED",
      "TIMED_OUT",
      "NOT_RECEIVED",
      "EXPIRED",
    ])
      expect(printOutcomeWords(outcome).tone).toBe("bad");
    expect(printOutcomeWords("AN_OUTCOME_ADDED_LATER").words).toBe("Other");
    expect(printDocumentWords("KITCHEN_TICKET")).toBe("Kitchen ticket");
    expect(printDocumentWords("CUSTOMER_RECEIPT")).toBe("Receipt");
  });
});

describe("orders asked for a set time", () => {
  const now = Date.parse("2026-12-25T18:00:00Z");
  const tomorrow = order({
    id: "tomorrow",
    requestedTime: "2026-12-26T18:30:00Z",
    kitchenAt: "2026-12-26T18:10:00Z",
  });
  const tonight = order({
    id: "tonight",
    requestedTime: "2026-12-25T23:00:00Z",
    kitchenAt: "2026-12-25T22:40:00Z",
  });
  // Asked for a little later, but the kitchen should already have started.
  const due = order({
    id: "due",
    requestedTime: "2026-12-25T18:15:00Z",
    kitchenAt: "2026-12-25T17:55:00Z",
  });
  const asap = order({ id: "asap", placedAt: "2026-12-25T17:50:00Z" });

  it("goes by when the kitchen should start, and by the asked-for time without one", () => {
    expect(startsAt(tomorrow)).toBe(Date.parse("2026-12-26T18:10:00Z"));
    expect(startsAt({ requestedTime: "2026-12-26T18:30:00Z" })).toBe(
      Date.parse("2026-12-26T18:30:00Z"),
    );
    expect(isLater(tomorrow, now)).toBe(true);
    expect(isLater(due, now)).toBe(false);
  });

  it("leaves an order for as soon as possible as it was", () => {
    expect(startsAt(asap)).toBeUndefined();
    expect(isLater(asap, now)).toBe(false);
    // A start time alone does not make an order a scheduled one.
    expect(isLater({ kitchenAt: "2026-12-26T18:10:00Z" }, now)).toBe(false);
    expect(isLater({ requestedTime: "not a time" }, now)).toBe(false);
  });

  it("lists later orders last, the soonest to start first", () => {
    expect(
      sortOpen([tomorrow, asap, tonight, due], now).map((one) => one.id),
    ).toEqual(["asap", "due", "tonight", "tomorrow"]);
  });

  it("sets the later rows apart without moving the others", () => {
    const grouped = nowThenLater([tomorrow, asap, due, tonight], now);
    expect(grouped.rows.map((one) => one.id)).toEqual([
      "asap",
      "due",
      "tomorrow",
      "tonight",
    ]);
    expect(grouped.laterFrom).toBe(2);
    expect(grouped.later).toBe(2);
    expect(nowThenLater([asap, due], now)).toMatchObject({
      laterFrom: 2,
      later: 0,
    });
  });
});

describe("where an order came from", () => {
  it("is said for the app and the till, and not for the website", () => {
    expect(sourceWords({ channel: "APP" })).toBe("From the app");
    expect(sourceWords({ channel: "TILL" })).toBe("From the till");
    expect(sourceWords({ channel: "WEBSITE" })).toBeUndefined();
    // An older backend sends no channel.
    expect(sourceWords({})).toBeUndefined();
    expect(placedWords({ channel: "APP" })).toBe(
      "Placed by the guest in the app",
    );
    expect(placedWords({ channel: "TILL" })).toBe("Taken at the till");
    expect(placedWords({})).toBe("Placed by the guest");
  });

  it("names the place outside, and the order's number there", () => {
    expect(sourceWords({ channel: "DOORDASH", externalNumber: "8841" })).toBe(
      "From DoorDash, #8841",
    );
    expect(sourceWords({ channel: "GRUBHUB" })).toBe("From Grubhub");
    expect(sourceWords({ channel: "OTHER_WEBSITE" })).toBe(
      "From the other website",
    );
    expect(placedWords({ channel: "DOORDASH" })).toBe("Placed on DoorDash");
    expect(placedWords({ channel: "OTHER_TILL" })).toBe(
      "Taken at the other till",
    );
  });
});

describe("who ordered", () => {
  it("names a signed-in customer as it names a guest", () => {
    // A guest's order carries both names; a signed-in customer's only one.
    expect(orderName({ guestName: "Dev P.", customerName: "Dev P." })).toBe(
      "Dev P.",
    );
    expect(orderName({ customerName: "Maya Tamang" })).toBe("Maya Tamang");
    // An older backend sent a guest's name alone.
    expect(orderName({ guestName: "Dev P." })).toBe("Dev P.");
  });

  it("calls an order without a name a guest's", () => {
    // Staff need not ask at a till, and a place outside may send no name.
    for (const channel of [
      "TILL",
      "OTHER_TILL",
      "DOORDASH",
      "GRUBHUB",
      "OTHER_WEBSITE",
    ] as const)
      expect(orderName({ channel })).toBe("Guest");
    expect(orderName({ channel: "TILL", customerName: "  " })).toBe("Guest");
    // An older backend sends no channel, so nothing says an account is gone.
    expect(orderName({})).toBe("Guest");
  });

  it("says the account is gone only where a name is always given", () => {
    expect(orderName({ channel: "WEBSITE" })).toBe("Account deleted");
    expect(orderName({ channel: "APP" })).toBe("Account deleted");
  });

  it("calls an order without a name by its label first", () => {
    expect(orderName({ channel: "TILL", label: "Table 4" })).toBe("Table 4");
    expect(orderName({ channel: "OTHER_TILL", label: "Table 9" })).toBe(
      "Table 9",
    );
    expect(
      orderName({ channel: "TILL", label: "Table 4", customerName: "Maya" }),
    ).toBe("Maya");
  });

  it("tells a deleted account from a guest who gave nothing", () => {
    expect(isDeleted({ guest: {} })).toBe(false);
    expect(isDeleted({})).toBe(false);
    expect(isDeleted({ customer: { phone: "+12175550123" } })).toBe(false);
    // Signed in when ordering, and nobody to reach since.
    expect(isDeleted({ customerId: "c-1" })).toBe(true);
    // A guest's order that was theirs: words stand in for their details.
    expect(isDeleted({ guest: { name: "Deleted customer" } })).toBe(true);
  });

  it("does not blame a deleted account for a copied order without a name", () => {
    expect(orderName({ channel: "OTHER_TILL" })).toBe("Guest");
    expect(orderName({ channel: "DOORDASH", guestName: "Dev P." })).toBe(
      "Dev P.",
    );
  });

  it("reaches a signed-in customer by the details the backend now sends", () => {
    expect(
      orderContact({
        customer: {
          name: "Maya Tamang",
          phone: "+12175550188",
          email: "maya@example.test",
        },
      }),
    ).toEqual({
      name: "Maya Tamang",
      phone: "+12175550188",
      email: "maya@example.test",
    });
  });

  it("keeps a guest's details", () => {
    const guest = { name: "Dev P.", phone: "+12175550123", email: "d@e.test" };
    expect(orderContact({ customer: guest })).toEqual(guest);
  });

  it("has nothing for a customer who deleted their account", () => {
    expect(orderContact({})).toBeUndefined();
    expect(orderContact({ customer: {} })).toBeUndefined();
  });
});
