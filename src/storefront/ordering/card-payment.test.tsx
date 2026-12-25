import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { server } from "@/api/mock-server";
import { CardPayment } from "./card-payment";

// Stripe's own script cannot run here. These stand in for its fields and
// record what the page asks of it.
const stripe = {
  createConfirmationToken: vi.fn(),
  handleNextAction: vi.fn(),
};
const elements = { submit: vi.fn() };
const loadStripe = vi.fn((..._asked: unknown[]) => Promise.resolve(stripe));
vi.mock("@stripe/stripe-js/pure", () => ({
  loadStripe: (...asked: unknown[]) => loadStripe(...asked),
}));
vi.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: ReactNode }) => children,
  PaymentElement: () => <p>Card fields</p>,
  ExpressCheckoutElement: () => null,
  useStripe: () => stripe,
  useElements: () => elements,
}));

afterEach(() => vi.clearAllMocks());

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
  });
  expect(seen.tokens).toEqual(["ctoken_1"]);
  expect(onPaid).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: /Pay/ })).toBeNull();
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
  expect(onPaid).toHaveBeenCalled();
});

test("a bank check that fails says nothing was charged and lets the guest pay again", async () => {
  backend({
    confirms: [
      () => HttpResponse.json({ ...started, status: "REQUIRES_ACTION" }),
    ],
  });
  goodCard();
  stripe.handleNextAction.mockResolvedValue({
    error: { message: "We could not verify your card." },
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
    expect(onPaid).toHaveBeenCalledTimes(1);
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
