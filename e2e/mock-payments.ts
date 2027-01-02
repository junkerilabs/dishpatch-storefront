// The Payments screen's part of the stand-in backend (DS-66): a location's
// Stripe account, its payouts, refunds across orders and flagged payments.
// It follows the backend's controllers: only an owner reads the account and
// the payouts, and managers and owners read refunds and flagged payments.
import type { Call } from "./mock-settings";

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${`${n}`.padStart(12, "0")}`;
const downtown = uuid(9);
const usd = (amount: string) => ({ amount, currency: "USD" });

// Downtown takes cards; Riverside has not started.
const states = new Map<string, string>();
const resolved = new Set<string>();
const oauthStates = new Map<string, string>();

/** Each browser test starts from the same accounts and flags. */
export function resetPayments() {
  states.clear();
  resolved.clear();
  oauthStates.clear();
}
/** A test puts a location's account in a state: "RESTRICTED", "PAUSED"… */
export function setAccountState(locationId: string, state: string) {
  states.set(locationId, state);
}
const stateOf = (locationId: string) =>
  states.get(locationId) ??
  (locationId === downtown ? "ACTIVE" : "NOT_STARTED");

const bank = { name: "Example Bank", last4: "6789" };
const payouts = Array.from({ length: 14 }, (_, index) => {
  const day = `${24 - index}`.padStart(2, "0");
  const sales = 2510.2 - index * 137.3;
  const fees = 71.6 + index * 2.1;
  const refunds = index % 3 === 0 ? 20 : 0;
  return {
    payout: {
      id: `po_${index + 1}`,
      amount: usd((sales - fees - refunds).toFixed(2)),
      arrivalDate: `2026-12-${day}`,
      status: index === 0 ? "IN_TRANSIT" : index === 5 ? "FAILED" : "PAID",
      ...(index === 5
        ? {
            failureReason:
              "The bank account is closed. Add another bank account in Stripe, and the payout is sent again.",
          }
        : {}),
      // Stripe does not always say which bank.
      ...(index === 7 ? {} : { bank }),
    },
    parts: {
      payments: 71 - index * 3,
      sales: usd(sales.toFixed(2)),
      fees: usd((-fees).toFixed(2)),
      refunds: usd((-refunds).toFixed(2)),
      disputes: usd(index === 2 ? "-42.60" : "0.00"),
      other: usd("0.00"),
    },
  };
});

const refunds = Array.from({ length: 8 }, (_, index) => ({
  id: uuid(7000 + index),
  // The seeded orders: Downtown's are the even ones.
  orderId: uuid(100 + index),
  orderNumber: `A-${101 + index}`,
  locationId: index % 2 ? uuid(10) : downtown,
  amount: usd(["13.50", "46.90", "27.40", "8.00"][index % 4]),
  reason: [
    "An item was missing",
    "Order arrived late",
    "Cancelled by the kitchen",
    "",
  ][index % 4],
  requestedAt: `2026-12-${22 - index}T19:1${index}:00Z`,
  source: index === 4 ? "STRIPE_DASHBOARD" : "DISHPATCH",
  status: index === 2 ? "FAILED" : index === 6 ? "PENDING" : "SUCCEEDED",
}));

const flags = [
  {
    paymentId: uuid(7101),
    orderId: uuid(100),
    locationId: downtown,
    amount: "186.40",
    currency: "USD",
    status: "SUCCEEDED",
    flagReason:
      "The order was cancelled before this payment arrived; refund the customer.",
    flaggedAt: "2026-12-22T18:02:00Z",
    ageSeconds: 5400,
  },
  {
    paymentId: uuid(7102),
    orderId: uuid(101),
    locationId: uuid(10),
    amount: "31.20",
    currency: "USD",
    status: "SUCCEEDED",
    flagReason:
      "Stripe has not reported the processing fee for this payment; check it in Stripe.",
    flaggedAt: "2026-12-21T12:30:00Z",
    ageSeconds: 111600,
  },
];

/** Answers a Payments call. False when the call is not one of these. */
export function paymentsRoutes(call: Call): boolean {
  const { route, role, send, search } = call;
  const refuse = (status: number, code: string) => {
    call.refuse(status, code);
    return true;
  };
  const staffOnly = role !== "OWNER" && role !== "MANAGER";
  // A manager works at both locations, as GET /me says.

  if (route === "GET /refunds") {
    if (staffOnly) return refuse(403, "FORBIDDEN");
    const where = search.get("locationId");
    const size = Number(search.get("size") ?? 20);
    const start = Number(search.get("cursor") ?? 0);
    const own = refunds.filter((one) => !where || one.locationId === where);
    send(200, {
      refunds: own.slice(start, start + size),
      ...(start + size < own.length ? { nextCursor: `${start + size}` } : {}),
    });
    return true;
  }
  if (route === "GET /payments/flagged") {
    if (staffOnly) return refuse(403, "FORBIDDEN");
    const open = flags.filter((flag) => !resolved.has(flag.paymentId));
    send(200, {
      content: open,
      page: { size: 50, number: 0, totalElements: open.length, totalPages: 1 },
    });
    return true;
  }
  // An order's disputes (DS-68). Nearly every order has none.
  const disputed = /^GET \/orders\/([^/]+)\/disputes$/.exec(route);
  if (disputed) {
    if (staffOnly) return refuse(403, "FORBIDDEN");
    const day = 24 * 60 * 60 * 1000;
    const at = (days: number) =>
      new Date(Date.now() + days * day).toISOString();
    const dispute = {
      providerId: "dp_example",
      currency: "USD",
    };
    send(
      200,
      disputed[1] === uuid(100)
        ? [
            {
              ...dispute,
              id: uuid(7201),
              amount: "186.40",
              reason: "product_not_received",
              status: "NEEDS_RESPONSE",
              evidenceDueBy: at(5.5),
              openedAt: at(-2),
            },
          ]
        : disputed[1] === uuid(102)
          ? [
              {
                ...dispute,
                id: uuid(7202),
                amount: "24.75",
                reason: "fraudulent",
                status: "LOST",
                outcome: "LOST",
                evidenceDueBy: at(-20),
                openedAt: at(-40),
                closedAt: at(-9),
                feeReturned: "0.99",
              },
            ]
          : [],
    );
    return true;
  }
  const resolve = /^POST \/payments\/([^/]+)\/flag-resolution$/.exec(route);
  if (resolve) {
    if (staffOnly) return refuse(403, "FORBIDDEN");
    const flag = flags.find((one) => one.paymentId === resolve[1]);
    if (!flag || resolved.has(flag.paymentId))
      return refuse(404, "PAYMENT_NOT_FOUND");
    if (!String(JSON.parse(call.body).resolution ?? "").trim())
      return refuse(400, "VALIDATION_FAILED");
    resolved.add(flag.paymentId);
    send(200, flag);
    return true;
  }

  // The ways to Stripe's own pages (DS-67). Each link's state works once.
  const start =
    /^POST \/admin\/locations\/([^/]+)\/payments\/(onboarding|connect-existing|connect-existing\/complete)$/.exec(
      route,
    );
  if (start) {
    if (role !== "OWNER") return refuse(403, "FORBIDDEN");
    const [, locationId, what] = start;
    const now = stateOf(locationId);
    const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
    if (what === "onboarding") {
      if (now === "NOT_STARTED" || now === "DISCONNECTED")
        states.set(locationId, "ONBOARDING");
      send(200, {
        url: `https://accounts.stripe.com/r/acct_test#alu_test_${locationId}`,
        expiresAt,
      });
      return true;
    }
    if (now !== "NOT_STARTED" && now !== "DISCONNECTED")
      return refuse(409, "PAYMENT_ACCOUNT_EXISTS");
    if (what === "connect-existing") {
      const state = `st_${oauthStates.size + 1}`;
      oauthStates.set(state, locationId);
      send(200, {
        url: `https://connect.stripe.com/oauth/authorize?state=${state}`,
        expiresAt,
      });
      return true;
    }
    const answer = JSON.parse(call.body);
    // Declined, used before, or another location's.
    if (
      answer.error ||
      answer.code !== "good-code" ||
      oauthStates.get(answer.state) !== locationId
    )
      return refuse(422, "PAYMENT_CONNECT_REFUSED");
    oauthStates.delete(answer.state);
    states.set(locationId, "ACTIVE");
    send(200, { state: "ACTIVE", accountId: "acct_example" });
    return true;
  }

  const admin = /^GET \/admin\/locations\/([^/]+)\/payments\/(.+)$/.exec(route);
  if (!admin) return false;
  if (role !== "OWNER") return refuse(403, "FORBIDDEN");
  const [, locationId, what] = admin;
  const state = stateOf(locationId);
  if (what === "account") {
    const started = state !== "NOT_STARTED";
    send(200, {
      // An account whose payouts Stripe paused still reads ACTIVE.
      state: state === "PAUSED" ? "ACTIVE" : state,
      ...(started ? { accountId: "acct_example" } : {}),
      chargesEnabled: ["ACTIVE", "PAUSED", "RESTRICTED"].includes(state),
      payoutsEnabled: state === "ACTIVE",
      detailsSubmitted: started && state !== "ONBOARDING",
      requirementsDue:
        state === "RESTRICTED" || state === "PAUSED"
          ? [
              "external_account",
              "individual.verification.document",
              "individual.dob.day",
              "individual.dob.month",
              "company.registration_number",
            ]
          : [],
      ...(state === "DISCONNECTED"
        ? { disconnectedAt: "2026-12-20T15:00:00Z" }
        : {}),
    });
    return true;
  }
  // Without an account Stripe has nothing to report.
  if (!["ACTIVE", "PAUSED", "RESTRICTED"].includes(state))
    return refuse(409, "PAYMENT_ACCOUNT_NOT_READY");
  if (what === "overview") {
    send(200, {
      nextPayout: payouts[0].payout,
      available: [usd("0.00")],
      processing: [usd("1206.35")],
      month: {
        from: "2026-12-01",
        cardSales: usd("41860.20"),
        paidOut: usd("38912.40"),
        payouts: 17,
        processingFees: usd("1214.08"),
      },
    });
    return true;
  }
  if (what === "payouts") {
    const size = Number(search.get("size") ?? 10);
    const start = Number(search.get("cursor") ?? 0);
    send(200, {
      payouts: payouts.slice(start, start + size),
      ...(start + size < payouts.length
        ? { nextCursor: `${start + size}` }
        : {}),
    });
    return true;
  }
  const one = payouts.find(({ payout }) => what === `payouts/${payout.id}`);
  if (!one) return refuse(404, "PAYOUT_NOT_FOUND");
  send(200, {
    ...one,
    entries: [
      {
        id: "txn_1",
        kind: "SALE",
        orderId: uuid(100),
        orderNumber: "A-101",
        at: "2026-12-22T18:40:00Z",
        amount: usd("46.20"),
        fee: usd("-1.64"),
      },
      {
        id: "txn_2",
        kind: "REFUND",
        orderId: uuid(102),
        orderNumber: "A-103",
        at: "2026-12-22T20:05:00Z",
        amount: usd("-13.50"),
        fee: usd("0.00"),
      },
      {
        id: "txn_3",
        kind: "FEE",
        at: "2026-12-22T23:00:00Z",
        amount: usd("-2.00"),
      },
    ],
  });
  return true;
}
