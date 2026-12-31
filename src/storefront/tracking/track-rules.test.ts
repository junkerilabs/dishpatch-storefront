import { describe, expect, it } from "vitest";
import type { OrderResponse } from "@/api/generated/model";
import {
  askEveryMs,
  lookupProblem,
  orderIdFrom,
  orderLinkFrom,
  orderNumberFrom,
  paymentLine,
  trackHref,
  trackingOf,
} from "./track-rules";

const order = (
  over: Omit<Partial<OrderResponse>, "status"> & { status: string },
) =>
  ({
    fulfillment: "PICKUP",
    payment: "PAID",
    placedAt: "2026-12-25T18:22:00Z",
    ...over,
  }) as OrderResponse;
const states = (found: ReturnType<typeof trackingOf>) =>
  found.steps.map((step) => `${step.label}:${step.state}`);

describe("pickup", () => {
  it.each([
    [
      "CONFIRMED",
      "Your order is confirmed",
      ["now", "later", "later", "later"],
    ],
    [
      "PREPARING",
      "Your order is in the kitchen",
      ["done", "now", "later", "later"],
    ],
    [
      "READY_FOR_PICKUP",
      "Your order is ready",
      ["done", "done", "now", "later"],
    ],
    ["READY", "Your order is ready", ["done", "done", "now", "later"]],
    ["PICKED_UP", "Your order was picked up", ["done", "done", "done", "done"]],
  ])("%s", (status, headline, expected) => {
    const found = trackingOf(order({ status }));
    expect(found.headline).toBe(headline);
    expect(found.steps.map((step) => step.state)).toEqual(expected);
    expect(found.steps[0]?.label).toBe("Order received and confirmed");
    expect(found.finished).toBe(status === "PICKED_UP");
  });
});

describe("delivery", () => {
  it.each([
    [
      "CONFIRMED",
      "Your order is confirmed",
      ["now", "later", "later", "later"],
    ],
    [
      "PREPARING",
      "Your order is in the kitchen",
      ["done", "now", "later", "later"],
    ],
    [
      "READY",
      "Your order is in the kitchen",
      ["done", "now", "later", "later"],
    ],
    [
      "OUT_FOR_DELIVERY",
      "Your order is on its way",
      ["done", "done", "now", "later"],
    ],
    ["DELIVERED", "Your order was delivered", ["done", "done", "done", "done"]],
  ])("%s", (status, headline, expected) => {
    const found = trackingOf(order({ status, fulfillment: "DELIVERY" }));
    expect(found.headline).toBe(headline);
    expect(found.steps.map((step) => step.state)).toEqual(expected);
    expect(found.steps.at(-1)?.label).toBe("Delivered");
    expect(found.finished).toBe(status === "DELIVERED");
  });

  it("says a packed order waits for the driver", () => {
    expect(
      trackingOf(order({ status: "READY", fulfillment: "DELIVERY" })).detail,
    ).toBe("Packed and waiting for the driver.");
  });
});

it("a cash order that waits to be accepted shows the two steps apart", () => {
  const found = trackingOf(order({ status: "PENDING", payment: "CASH_DUE" }));
  expect(states(found).slice(0, 2)).toEqual([
    "Order received:now",
    "Confirmed:later",
  ]);
  expect(found.headline).toBe("We have your order");
  expect(found.detail).toBe("The restaurant will confirm it shortly.");
});

it("keeps the two steps apart after a person accepted a cash order", () => {
  const found = trackingOf(
    order({
      status: "PREPARING",
      payment: "CASH_DUE",
      history: [
        { from: "PENDING", to: "CONFIRMED", changedAt: "2026-12-25T18:25:00Z" },
        {
          from: "CONFIRMED",
          to: "PREPARING",
          changedAt: "2026-12-25T18:26:00Z",
        },
      ],
    }),
  );
  expect(states(found).slice(0, 3)).toEqual([
    "Order received:done",
    "Confirmed:done",
    "In the kitchen:now",
  ]);
  expect(found.steps[1]?.at).toBe("2026-12-25T18:25:00Z");
});

it("a cash order the backend accepted in the same moment shows one step", () => {
  const found = trackingOf(
    order({
      status: "CONFIRMED",
      payment: "CASH_DUE",
      history: [
        { from: "PENDING", to: "CONFIRMED", changedAt: "2026-12-25T18:22:01Z" },
      ],
    }),
  );
  expect(found.steps[0]?.label).toBe("Order received and confirmed");
});

it("a cash order confirmed as it was placed shows one step", () => {
  const found = trackingOf(order({ status: "CONFIRMED", payment: "CASH_DUE" }));
  expect(found.steps[0]).toMatchObject({
    label: "Order received and confirmed",
    state: "now",
    at: "2026-12-25T18:22:00Z",
  });
});

it("a card order waiting for its payment says so", () => {
  const found = trackingOf(
    order({ status: "PENDING", payment: "AWAITING_CARD_PAYMENT" }),
  );
  expect(found.headline).toBe("Your order is waiting for its payment");
  expect(found.steps[0]?.label).toBe("Order received and confirmed");
});

it("skipped steps read as done", () => {
  // Straight from confirmed to picked up.
  const found = trackingOf(
    order({
      status: "PICKED_UP",
      history: [
        {
          from: "CONFIRMED",
          to: "PICKED_UP",
          changedAt: "2026-12-25T18:40:00Z",
        },
      ],
    }),
  );
  expect(found.steps.every((step) => step.state === "done")).toBe(true);
  expect(
    found.steps.find((step) => step.key === "kitchen")?.at,
  ).toBeUndefined();
  expect(found.steps.at(-1)?.at).toBe("2026-12-25T18:40:00Z");
});

describe("a cancelled order", () => {
  const cancelled = (over: Partial<OrderResponse> = {}) =>
    trackingOf(
      order({
        status: "CANCELLED",
        customerId: "customer-1",
        totals: { total: "40.84", currency: "USD" },
        history: [
          { to: "CONFIRMED", changedAt: "2026-12-25T18:22:05Z" },
          {
            to: "CANCELLED",
            changedAt: "2026-12-25T18:31:00Z",
            changedBy: "staff-7",
            reason: " We ran out of momo. ",
          },
        ],
        ...over,
      }),
    );

  it("says who cancelled it, when and why, and stops asking", () => {
    const found = cancelled();
    expect(found).toMatchObject({
      headline: "This order was cancelled",
      finished: true,
      cancelled: true,
      cancellation: {
        by: "restaurant",
        at: "2026-12-25T18:31:00Z",
        reason: "We ran out of momo.",
      },
    });
    // What it had reached, then the end.
    expect(found.steps.map((step) => step.label)).toEqual([
      "Order received",
      "Confirmed",
      "Cancelled by the restaurant",
    ]);
  });

  it("knows the customer's own cancellation from the restaurant's", () => {
    const own = cancelled({
      history: [{ to: "CANCELLED", changedBy: "customer-1" }],
    });
    expect(own.cancellation?.by).toBe("customer");
    expect(own.steps.at(-1)?.label).toBe("Cancelled by you");
  });

  it("names nobody when the server names nobody, and gives no reason it was not given", () => {
    const found = cancelled({ history: [{ to: "CANCELLED", reason: "  " }] });
    expect(found.cancellation).toMatchObject({ by: undefined });
    expect(found.cancellation?.reason).toBeUndefined();
    expect(found.steps.map((step) => step.label)).toEqual([
      "Order received",
      "Cancelled",
    ]);
    // No history at all still reads as cancelled.
    expect(cancelled({ history: undefined }).cancelled).toBe(true);
  });

  it.each([
    ["REFUNDED", { total: "40.84", refunded: "40.84" }, "refunded", "40.84"],
    // A refund in full that the totals do not spell out is the total.
    ["REFUNDED", { total: "40.84" }, "refunded", "40.84"],
    [
      "PARTIALLY_REFUNDED",
      { total: "40.84", refunded: "11.50" },
      "partly",
      "11.50",
    ],
    ["PAID", { total: "40.84" }, "paid", undefined],
    ["CASH_DUE", { total: "40.84" }, "cash", undefined],
    ["AWAITING_CARD_PAYMENT", { total: "40.84" }, "unpaid", undefined],
  ] as const)(
    "reports the money as the server has it: %s %o",
    (payment, totals, kind, amount) => {
      const { money } = cancelled({ payment, totals }).cancellation ?? {};
      expect(money).toEqual(amount ? { kind, amount } : { kind });
    },
  );
});

describe("finding an order by its number and email", () => {
  it("sends the number without the sign a guest may type", () => {
    expect(orderNumberFrom("  #A-1042 ")).toBe("A-1042");
    expect(orderNumberFrom("# 77")).toBe("77");
    expect(orderNumberFrom("   ")).toBe("");
  });

  it("gives one answer for every wrong pair", () => {
    const answer = lookupProblem({ status: 404, code: "ORDER_NOT_FOUND" });
    expect(answer).toBe(
      "We could not find an order with that number and email. Check both and try again.",
    );
    for (const problem of [
      { status: 400, code: "VALIDATION_FAILED" },
      { status: 403, code: "TENANT_MISMATCH" },
      { status: 404 },
      { status: 422, code: "EMAIL_MISMATCH" },
    ])
      expect(lookupProblem(problem)).toBe(answer);
  });

  it("says when to try again after too many tries", () => {
    expect(lookupProblem({ status: 429, retryAfter: 120 })).toBe(
      "Too many tries. Please try again in 2 minutes.",
    );
    expect(lookupProblem({ status: 429, retryAfter: 61 })).toBe(
      "Too many tries. Please try again in 2 minutes.",
    );
    expect(lookupProblem({ status: 429, retryAfter: 30 })).toBe(
      "Too many tries. Please try again in a minute.",
    );
    expect(lookupProblem({ status: 429 })).toBe(
      "Too many tries. Please wait a while, then try again.",
    );
  });

  it("tells a failed check and a failing server apart from a wrong pair", () => {
    expect(lookupProblem({ status: 400, code: "TURNSTILE_FAILED" })).toMatch(
      /complete the check/,
    );
    expect(lookupProblem({ status: 503 })).toMatch(/just now/);
    expect(lookupProblem({ status: 0 })).toMatch(/just now/);
  });
});

it("an unknown status shows Other without breaking", () => {
  const found = trackingOf(order({ status: "A_STATUS_ADDED_LATER" }));
  expect(found.headline).toBe("Other");
  expect(found.steps.every((step) => step.state === "later")).toBe(true);
  expect(found.finished).toBe(false);
});

it("says how the order is paid, with no card number", () => {
  const line = (payment: string) => paymentLine({ payment });
  expect(line("PAID")).toBe("Paid online");
  expect(line("CASH_DUE")).toBe("Pay in cash");
  expect(line("AWAITING_CARD_PAYMENT")).toBe("Not paid yet");
  expect(line("A_PAYMENT_ADDED_LATER")).toBeUndefined();
});

it.each([
  ["ONLINE", "Paid online"],
  ["CASH_ON_PICKUP", "Paid in cash"],
  ["CASH_ON_DELIVERY", "Paid in cash"],
  ["CASH_AT_TILL", "Paid in cash"],
  ["A_WAY_ADDED_LATER", "Paid"],
])("a guest who paid by %s reads: %s", (paymentMethod, words) => {
  expect(paymentLine({ payment: "PAID", paymentMethod })).toBe(words);
  expect(paymentLine({ payment: "PARTIALLY_REFUNDED", paymentMethod })).toBe(
    `${words}, partly refunded`,
  );
});

it("asks every few seconds, slower in the background, and stops at the end", () => {
  expect(askEveryMs(false, false)).toBe(5000);
  expect(askEveryMs(true, false)).toBe(30000);
  expect(askEveryMs(false, true)).toBe(false);
});

it("links a guest by the order's link and a customer by the order", () => {
  expect(trackHref({ id: "o-1", guestToken: "a b" })).toBe(
    "/orders/lookup?token=a%20b",
  );
  expect(trackHref({ id: "o-1" })).toBe("/orders/lookup?order=o-1");
});

it("takes only a plain link or order id from the address", () => {
  expect(orderLinkFrom("aB3_-x")).toBe("aB3_-x");
  for (const crafted of ["../auth/logout", "a/b", "a?b=1", "a%2Fb", "", ".."])
    expect(orderLinkFrom(crafted)).toBeUndefined();
  expect(orderLinkFrom(null)).toBeUndefined();
  expect(orderIdFrom("00000000-0000-4000-8000-0000000001f4")).toBe(
    "00000000-0000-4000-8000-0000000001f4",
  );
  expect(orderIdFrom("../me")).toBeUndefined();
  expect(orderIdFrom("o-1")).toBeUndefined();
});
