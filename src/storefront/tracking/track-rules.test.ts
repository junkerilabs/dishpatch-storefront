import { describe, expect, it } from "vitest";
import type { OrderResponse } from "@/api/generated/model";
import {
  askEveryMs,
  orderIdFrom,
  orderLinkFrom,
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

it("a cancelled order has no steps and gives the reason", () => {
  const found = trackingOf(
    order({
      status: "CANCELLED",
      history: [{ to: "CANCELLED", reason: "Out of momo" }],
    }),
  );
  expect(found).toMatchObject({
    headline: "This order was cancelled",
    detail: "Out of momo",
    steps: [],
    finished: true,
    cancelled: true,
  });
});

it("an unknown status shows Other without breaking", () => {
  const found = trackingOf(order({ status: "A_STATUS_ADDED_LATER" }));
  expect(found.headline).toBe("Other");
  expect(found.steps.every((step) => step.state === "later")).toBe(true);
  expect(found.finished).toBe(false);
});

it("says how the order is paid, with no card number", () => {
  expect(paymentLine("PAID")).toBe("Paid online");
  expect(paymentLine("CASH_DUE")).toBe("Pay in cash");
  expect(paymentLine("AWAITING_CARD_PAYMENT")).toBe("Not paid yet");
  expect(paymentLine("A_PAYMENT_ADDED_LATER")).toBeUndefined();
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
