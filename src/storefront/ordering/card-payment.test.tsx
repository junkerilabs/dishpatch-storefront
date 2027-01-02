import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { server } from "@/api/mock-server";
import { type CardFirst, CardPayment } from "./card-payment";

// Stripe's own script cannot run here. These stand in for its fields and
// record what the page asks of it.
const stripe = {
  createConfirmationToken: vi.fn(),
  handleNextAction: vi.fn(),
};
const elements = { submit: vi.fn() };
const loadStripe = vi.fn((..._asked: unknown[]) => Promise.resolve(stripe));
/** The options of Stripe's fields, of its card form and of its buttons. */
const asked: Record<string, unknown> = {};
let customer: { id: string } | undefined;
vi.mock("@/storefront/customer", () => ({ useCustomer: () => customer }));
vi.mock("@stripe/stripe-js/pure", () => ({
  loadStripe: (...asked: unknown[]) => loadStripe(...asked),
}));
vi.mock("@stripe/react-stripe-js", () => ({
  Elements: ({
    children,
    options,
  }: {
    children: ReactNode;
    options?: unknown;
  }) => {
    asked.fields = options;
    return children;
  },
  PaymentElement: ({ options }: { options?: unknown }) => {
    asked.card = options;
    return <p>Card fields</p>;
  },
  ExpressCheckoutElement: ({ options }: { options?: unknown }) => {
    asked.wallets = options;
    return null;
  },
  useStripe: () => stripe,
  useElements: () => elements,
}));

afterEach(() => {
  vi.clearAllMocks();
  customer = undefined;
});

const started = {
  paymentId: "pay-1",
  clientSecret: "pi_1_secret_1",
  publishableKey: "pk_test_location",
  stripeAccount: "acct_location",
  status: "REQUIRES_PAYMENT_METHOD",
  amount: "13.53",
  currency: "USD",
};
const problem = (status: number, code: string) =>
  HttpResponse.json({ status, code, title: code }, { status });

/** The guest's payment calls, answering in turn from each list. */
function backend({
  starts = [() => HttpResponse.json(started)],
  confirms = [],
}: {
  starts?: (() => Response)[];
  confirms?: (() => Response)[];
}) {
  const seen = { starts: 0, tokens: [] as string[] };
  server.use(
    http.post("*/api/v1/orders/lookup/link-1/payment", () => {
      const answer = starts[Math.min(seen.starts, starts.length - 1)];
      seen.starts += 1;
      return answer?.();
    }),
    http.post(
      "*/api/v1/orders/lookup/link-1/payment/confirmation",
      async ({ request }) => {
        const { confirmationToken } = (await request.json()) as {
          confirmationToken: string;
        };
        seen.tokens.push(confirmationToken);
        return confirms[Math.min(seen.tokens.length, confirms.length) - 1]?.();
      },
    ),
  );
  return seen;
}

const goodCard = () => {
  elements.submit.mockResolvedValue({});
  stripe.createConfirmationToken.mockResolvedValue({
    confirmationToken: { id: "ctoken_1" },
  });
};
const show = (onPaid = vi.fn()) => {
  render(
    <CardPayment
      orderId="order-1"
      guestToken="link-1"
      helpPhone="(555) 010-0142"
      onPaid={onPaid}
    />,
  );
  return onPaid;
};

test("a good card is paid on the restaurant's own Stripe account", async () => {
  const seen = backend({
    confirms: [
      () =>
        HttpResponse.json({ ...started, status: "SUCCEEDED", amount: "13.94" }),
    ],
  });
  goodCard();
  const onPaid = show();
  await userEvent.click(
    await screen.findByRole("button", { name: "Pay $13.53" }),
  );
  // The backend's answer, with the surcharge it added, is what is shown.
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Payment received: $13.94. Thank you.",
  );
  expect(loadStripe).toHaveBeenCalledWith("pk_test_location", {
    stripeAccount: "acct_location",
    developerTools: { assistant: { enabled: false } },
  });
  expect(seen.tokens).toEqual(["ctoken_1"]);
  // The thanks can be on screen a moment before the page is told.
  await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("button", { name: /Pay/ })).toBeNull();
});

test("an order paid later offers a card, Apple Pay and Google Pay alone", async () => {
  backend({
    confirms: [() => HttpResponse.json({ ...started, status: "SUCCEEDED" })],
  });
  goodCard();
  show();
  await userEvent.click(
    await screen.findByRole("button", { name: "Pay $13.53" }),
  );
  // Made for the amount and not from the payment, which would offer all that
  // the restaurant's Stripe Dashboard has switched on.
  expect(asked.fields).toEqual({
    mode: "payment",
    amount: 1353,
    currency: "usd",
    allowedPaymentMethodTypes: ["card"],
    appearance: expect.anything(),
  });
  expect(asked.card).toMatchObject({ wallets: { link: "never" } });
  expect(asked.wallets).toMatchObject({
    paymentMethods: {
      applePay: "always",
      googlePay: "always",
      link: "never",
      klarna: "never",
    },
  });
  // The bank sends the guest back to this page, without the order's link.
  expect(stripe.createConfirmationToken).toHaveBeenCalledWith({
    elements,
    params: { return_url: `${location.origin}${location.pathname}` },
  });
});

test("the bank's extra check finishes the payment", async () => {
  backend({
    confirms: [
      () => HttpResponse.json({ ...started, status: "REQUIRES_ACTION" }),
    ],
  });
  goodCard();
  stripe.handleNextAction.mockResolvedValue({
    paymentIntent: { status: "succeeded" },
  });
  const onPaid = show();
  await userEvent.click(await screen.findByRole("button", { name: /^Pay/ }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Payment received",
  );
  expect(stripe.handleNextAction).toHaveBeenCalledWith({
    clientSecret: "pi_1_secret_1",
  });
  // The thanks can be on screen a moment before the page is told.
  await waitFor(() => expect(onPaid).toHaveBeenCalled());
});

test("a bank check that fails says nothing was charged and lets the guest pay again", async () => {
  backend({
    confirms: [
      () => HttpResponse.json({ ...started, status: "REQUIRES_ACTION" }),
    ],
  });
  goodCard();
  stripe.handleNextAction.mockResolvedValue({
    error: {
      code: "payment_intent_authentication_failure",
      message: "We could not verify your card.",
    },
  });
  const onPaid = show();
  await userEvent.click(await screen.findByRole("button", { name: /^Pay/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "We could not verify your card. Nothing was charged.",
  );
  expect(
    await screen.findByRole("button", { name: /Try payment again/ }),
  ).toBeEnabled();
  expect(onPaid).not.toHaveBeenCalled();
});

test("a payment still processing says so and never asks for a second one", async () => {
  const seen = backend({
    confirms: [() => HttpResponse.json({ ...started, status: "PROCESSING" })],
  });
  goodCard();
  const onPaid = show();
  await userEvent.click(await screen.findByRole("button", { name: /^Pay/ }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Your payment is being processed. You do not need to pay again.",
  );
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByText("Card fields")).toBeNull();
  expect(seen.tokens).toHaveLength(1);
  expect(onPaid).not.toHaveBeenCalled();
});

test("a payment found processing after a reload shows no card form, then the answer", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    backend({
      starts: [
        () => HttpResponse.json({ ...started, status: "PROCESSING" }),
        () => problem(409, "ORDER_ALREADY_PAID"),
      ],
    });
    const onPaid = show();
    expect(await screen.findByRole("status")).toHaveTextContent(
      "being processed",
    );
    expect(screen.queryByText("Card fields")).toBeNull();
    await vi.advanceTimersByTimeAsync(5100);
    // The second answer comes over the mock network: give it room on a
    // busy machine.
    await waitFor(
      () =>
        expect(screen.getByRole("status")).toHaveTextContent(
          "Payment received",
        ),
      { timeout: 5000 },
    );
    await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1));
  } finally {
    vi.useRealTimers();
  }
});

test("a refused card keeps the form and says nothing was charged", async () => {
  const seen = backend({
    confirms: [
      () => problem(422, "PAYMENT_CARD_REFUSED"),
      () => HttpResponse.json({ ...started, status: "SUCCEEDED" }),
    ],
  });
  goodCard();
  show();
  await userEvent.click(await screen.findByRole("button", { name: /^Pay/ }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Your card was declined");
  expect(alert).toHaveTextContent(
    "Your card was not accepted, and nothing was charged.",
  );
  expect(alert).toHaveTextContent("Your order is saved, with every detail.");
  // The same card, another card or a wallet: the fields are still here.
  expect(screen.getByText("Card fields")).toBeVisible();
  expect(screen.getByRole("link", { name: "(555) 010-0142" })).toHaveAttribute(
    "href",
    "tel:5550100142",
  );
  stripe.createConfirmationToken.mockResolvedValue({
    confirmationToken: { id: "ctoken_2" },
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Try payment again · $13.53" }),
  );
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Payment received",
  );
  expect(seen.tokens).toEqual(["ctoken_1", "ctoken_2"]);
});

test("card details that Stripe refuses never reach the backend", async () => {
  const seen = backend({});
  elements.submit.mockResolvedValue({
    error: { message: "Your card number is incomplete." },
  });
  show();
  await userEvent.click(await screen.findByRole("button", { name: /^Pay/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Your card number is incomplete.",
  );
  expect(stripe.createConfirmationToken).not.toHaveBeenCalled();
  expect(seen.tokens).toEqual([]);
});

test("a location that cannot take cards says so, with a way to try again", async () => {
  backend({ starts: [() => problem(422, "PAYMENTS_NOT_CONFIGURED")] });
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "cannot take card payments right now",
  );
  expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  expect(loadStripe).not.toHaveBeenCalled();
});

test("a signed-in customer pays by the order, not by a link", async () => {
  let asked = 0;
  server.use(
    http.post("*/api/v1/orders/order-1/payment", () => {
      asked += 1;
      return HttpResponse.json(started);
    }),
  );
  render(<CardPayment orderId="order-1" />);
  expect(
    await screen.findByRole("button", { name: "Pay $13.53" }),
  ).toBeVisible();
  expect(asked).toBe(1);
});

// The card form was on checkout: the order is new, and a token made before
// it existed pays for it (the location's `cardPayment`).
const cardFirst = (more: Partial<CardFirst> = {}): CardFirst => ({
  setup: { publishableKey: "pk_test_location", stripeAccount: "acct_location" },
  stripe: Promise.resolve(stripe as never),
  amount: 1353,
  currency: "usd",
  label: "$13.53",
  returnUrl: "https://namche.example/checkout",
  token: "ctoken_first",
  ...more,
});
const showFirst = (card: CardFirst, onPaid = vi.fn()) => {
  render(
    <CardPayment
      orderId="order-1"
      guestToken="link-1"
      helpPhone="(555) 010-0142"
      onPaid={onPaid}
      card={card}
    />,
  );
  return onPaid;
};

test("a token made before the order pays for it at once, with no payment call first", async () => {
  const seen = backend({
    confirms: [() => HttpResponse.json({ ...started, status: "SUCCEEDED" })],
  });
  const onPaid = showFirst(cardFirst());
  expect(screen.getByRole("status")).toHaveTextContent("Taking your payment…");
  expect(screen.queryByText("Card fields")).toBeNull();
  await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1));
  expect(seen.tokens).toEqual(["ctoken_first"]);
  expect(seen.starts).toBe(0);
});

test("a refused first card asks for a new one, and pays for the same order", async () => {
  const seen = backend({
    confirms: [
      () => problem(422, "PAYMENT_CARD_REFUSED"),
      () => HttpResponse.json({ ...started, status: "SUCCEEDED" }),
    ],
  });
  goodCard();
  const onPaid = showFirst(cardFirst());
  expect(await screen.findByText("Your card was declined")).toBeVisible();
  expect(await screen.findByText("Card fields")).toBeVisible();
  await userEvent.click(
    screen.getByRole("button", { name: "Try payment again · $13.53" }),
  );
  await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1));
  // A new token, on the same order, and still no payment call first.
  expect(seen.tokens).toEqual(["ctoken_first", "ctoken_1"]);
  expect(seen.starts).toBe(0);
  expect(stripe.createConfirmationToken).toHaveBeenCalledWith({
    elements,
    params: { return_url: "https://namche.example/checkout" },
  });
});

test("the bank's check is followed by the same token again where cards alone are taken", async () => {
  const seen = backend({
    confirms: [
      () => HttpResponse.json({ ...started, status: "REQUIRES_ACTION" }),
      () => HttpResponse.json({ ...started, status: "SUCCEEDED" }),
    ],
  });
  stripe.handleNextAction.mockResolvedValue({
    paymentIntent: { status: "requires_confirmation" },
  });
  const onPaid = showFirst(
    cardFirst({
      setup: {
        publishableKey: "pk_test_location",
        allowedPaymentMethodTypes: ["card"],
      },
    }),
  );
  await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1));
  expect(stripe.handleNextAction).toHaveBeenCalledWith({
    clientSecret: "pi_1_secret_1",
  });
  expect(seen.tokens).toEqual(["ctoken_first", "ctoken_first"]);
});

test("the bank's check alone finishes the payment where other ways to pay are taken", async () => {
  const seen = backend({
    confirms: [
      () => HttpResponse.json({ ...started, status: "REQUIRES_ACTION" }),
    ],
  });
  stripe.handleNextAction.mockResolvedValue({
    paymentIntent: { status: "succeeded" },
  });
  const onPaid = showFirst(cardFirst());
  await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1));
  expect(seen.tokens).toEqual(["ctoken_first"]);
});

test("a bank check that fails asks for the card again, with nothing charged", async () => {
  const seen = backend({
    confirms: [
      () => HttpResponse.json({ ...started, status: "REQUIRES_ACTION" }),
    ],
  });
  stripe.handleNextAction.mockResolvedValue({
    error: {
      code: "payment_intent_authentication_failure",
      message: "We could not verify your card.",
    },
  });
  showFirst(cardFirst());
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "We could not verify your card. Nothing was charged.",
  );
  expect(await screen.findByText("Card fields")).toBeVisible();
  expect(seen.starts).toBe(0);
});

test("after a changed total, the token is used only when the guest presses", async () => {
  const seen = backend({
    confirms: [() => HttpResponse.json({ ...started, status: "SUCCEEDED" })],
  });
  const onPaid = showFirst(cardFirst({ wait: true, label: "$14.91" }));
  const pay = screen.getByRole("button", { name: "Pay $14.91" });
  expect(seen.tokens).toEqual([]);
  expect(screen.queryByText("Card fields")).toBeNull();
  await userEvent.click(pay);
  await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1));
  expect(seen.tokens).toEqual(["ctoken_first"]);
});

test.each([
  ["their own order", undefined, "secret-1"],
  ["an order opened by its link", "link-1", undefined],
])("a signed-in customer paying %s", async (_order, guestToken, secret) => {
  customer = { id: "u1" };
  backend({});
  const opened = vi.fn();
  server.use(
    http.post("*/api/v1/orders/order-1/payment", () =>
      HttpResponse.json(started),
    ),
    http.post("*/api/v1/locations/loc/saved-cards/session", () => {
      opened();
      return HttpResponse.json({ customerSessionClientSecret: "secret-1" });
    }),
  );
  render(
    <CardPayment orderId="order-1" guestToken={guestToken} locationId="loc" />,
  );
  expect(await screen.findByText("Card fields")).toBeVisible();
  // Their saved cards open for their own order only, never for a guest's.
  expect(asked.fields).toHaveProperty("allowedPaymentMethodTypes", ["card"]);
  expect(
    (asked.fields as { customerSessionClientSecret?: string })
      .customerSessionClientSecret,
  ).toBe(secret);
  expect(opened).toHaveBeenCalledTimes(secret ? 1 : 0);
});
