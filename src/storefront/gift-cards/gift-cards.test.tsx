import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { server } from "@/api/mock-server";
import { GiftCardBalance } from "./gift-card-balance";
import { purchasePatienceMs } from "./gift-card-bought";
import {
  codeAsTyped,
  giftCardPaid,
  offerOf,
  readAmount,
  usualAmounts,
} from "./gift-card-rules";
import { GiftCardShop } from "./gift-card-shop";

// Stripe's own script cannot run here. These stand in for its fields and
// record what the page asks of it.
const stripe = { confirmPayment: vi.fn() };
const loadStripe = vi.fn((..._asked: unknown[]) => Promise.resolve(stripe));
vi.mock("@stripe/stripe-js/pure", () => ({
  loadStripe: (...asked: unknown[]) => loadStripe(...asked),
}));
vi.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: ReactNode }) => children,
  PaymentElement: () => <p>Card fields</p>,
  useStripe: () => stripe,
  useElements: () => ({}),
}));

afterEach(() => vi.clearAllMocks());

const offer = { currency: "USD", least: "5.00", most: "500.00" };
const started = {
  purchaseId: "0199d8a4-0000-7000-8000-000000000001",
  clientSecret: "pi_1_secret_1",
  publishableKey: "pk_test_location",
  stripeAccount: "acct_location",
  amount: "50.00",
  currency: "USD",
};
const standing = (status: string) => ({
  status,
  amount: "50.00",
  currency: "USD",
  sentTo: "anna@example.test",
});

/** What the backend is asked, and its answers about the payment in turn. */
function backend(...answers: string[]) {
  const seen: { sent: unknown[]; keys: (string | null)[]; asked: number } = {
    sent: [],
    keys: [],
    asked: 0,
  };
  server.use(
    http.post(
      "*/api/v1/locations/loc-1/gift-card-purchases",
      async ({ request }) => {
        seen.sent.push(await request.json());
        seen.keys.push(request.headers.get("Idempotency-Key"));
        return HttpResponse.json(started, { status: 201 });
      },
    ),
    http.get(`*/api/v1/gift-card-purchases/${started.purchaseId}`, () => {
      const answer = answers[Math.min(seen.asked, answers.length - 1)];
      seen.asked += 1;
      return HttpResponse.json(standing(answer ?? "PROCESSING"));
    }),
  );
  return seen;
}

const shop = (props: Partial<Parameters<typeof GiftCardShop>[0]> = {}) =>
  render(
    <GiftCardShop
      locationId="loc-1"
      restaurant="Namche Kitchen"
      offer={offer}
      {...props}
    />,
  );
const type = (name: string, text: string) =>
  userEvent.type(screen.getByLabelText(name), text);
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));
async function you() {
  await type("Your name", "Sam");
  await type("Your email", "sam@example.test");
}

describe("what a website sells", () => {
  test("nothing, unless the backend names amounts and a currency", () => {
    expect(offerOf(undefined)).toBeUndefined();
    expect(offerOf({ sold: false })).toBeUndefined();
    expect(offerOf({ sold: true, ...offer })).toEqual(offer);
  });

  test("the usual amounts are the ones it sells", () => {
    expect(usualAmounts(offer)).toEqual(["25.00", "50.00", "100.00"]);
    expect(usualAmounts({ ...offer, least: "30.00", most: "60.00" })).toEqual([
      "50.00",
    ]);
  });

  test.each([
    ["40", "40.00"],
    ["$ 40.5", "40.50"],
    ["500", "500.00"],
  ])("%s is %s", (typed, amount) => {
    expect(readAmount(offer, typed)).toEqual({ amount });
  });

  test.each(["", "4.99", "500.01", "forty", "1e3", "10.005"])(
    "%j is no amount",
    (typed) => {
      expect(readAmount(offer, typed)).toEqual({
        problem: "Enter an amount from $5.00 to $500.00.",
      });
    },
  );

  test("a code is read in groups of four", () => {
    expect(codeAsTyped("abcd efgh-jkmnpqrsXX")).toBe("ABCD-EFGH-JKMN-PQRS");
    expect(codeAsTyped("abcd")).toBe("ABCD");
  });
});

test("a card for somebody else is paid, and the page says where it went", async () => {
  const seen = backend("PROCESSING", "SUCCEEDED");
  stripe.confirmPayment.mockResolvedValue({});
  shop();
  await userEvent.click(screen.getByRole("radio", { name: "Someone else" }));
  await type("Their name", "Anna");
  await type("Their email", "anna@example.test");
  await type("Your message (optional)", "Happy birthday");
  await you();
  await press("Continue to payment");

  expect(await screen.findByText("Card fields")).toBeVisible();
  expect(seen.sent).toEqual([
    {
      amount: "50.00",
      name: "Sam",
      email: "sam@example.test",
      recipient: {
        name: "Anna",
        email: "anna@example.test",
        message: "Happy birthday",
      },
    },
  ]);
  expect(loadStripe).toHaveBeenCalledWith("pk_test_location", {
    stripeAccount: "acct_location",
  });
  await press("Pay $50.00");
  expect(stripe.confirmPayment).toHaveBeenCalledWith(
    expect.objectContaining({
      redirect: "if_required",
      confirmParams: {
        return_url: expect.stringContaining(`?purchase=${started.purchaseId}`),
      },
    }),
  );

  expect(await screen.findByText(/You don't need to pay again/)).toBeVisible();
  await waitFor(
    () =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "The $50.00 gift card is on its way to anna@example.test.",
      ),
    { timeout: 6000 },
  );
  await press("Buy another gift card");
  expect(screen.getByLabelText("Your name")).toHaveValue("");
}, 15_000);

test("a refused card says so, and what was typed is there after Change", async () => {
  const { keys } = backend();
  stripe.confirmPayment.mockResolvedValue({
    error: { type: "card_error", message: "Your card was declined." },
  });
  shop();
  await you();
  await press("Continue to payment");
  await userEvent.click(
    await screen.findByRole("button", { name: "Pay $50.00" }),
  );

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Your card was declined. Nothing was charged.",
  );
  await press("Change");
  expect(screen.getByLabelText("Your email")).toHaveValue("sam@example.test");

  // The same purchase again is the same payment, and a changed one is not.
  await press("Continue to payment");
  await userEvent.click(await screen.findByRole("button", { name: "Change" }));
  await type("Your name", "my");
  await press("Continue to payment");
  await screen.findByRole("button", { name: "Change" });
  expect(keys[0]).toMatch(/^[\w-]{16,}$/);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[0]);
});

test("an amount of one's own is checked before anything is sent", async () => {
  const seen = backend();
  shop();
  await userEvent.click(screen.getByRole("radio", { name: "Other" }));
  await type("Amount", "3");
  await you();
  await press("Continue to payment");
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Enter an amount from $5.00 to $500.00.",
  );
  expect(screen.getByLabelText("Amount")).toHaveFocus();
  expect(seen.sent).toEqual([]);

  await userEvent.clear(screen.getByLabelText("Amount"));
  await type("Amount", "40");
  await press("Continue to payment");
  await screen.findByText("Card fields");
  expect(seen.sent).toEqual([
    { amount: "40.00", name: "Sam", email: "sam@example.test" },
  ]);
});

test("whoever comes back from their bank unpaid can try again", async () => {
  backend("REQUIRES_PAYMENT_METHOD");
  shop({ purchase: started.purchaseId });
  expect(
    await screen.findByRole("heading", { name: "Payment not completed" }),
  ).toBeVisible();
  await press("Try again");
  expect(screen.getByRole("form", { name: "Buy a gift card" })).toBeVisible();
});

test("only a clear answer says whether a card is paid", () => {
  expect(giftCardPaid("SUCCEEDED")).toBe(true);
  for (const status of ["REQUIRES_PAYMENT_METHOD", "CANCELED"])
    expect(giftCardPaid(status), status).toBe(false);
  for (const status of [
    undefined,
    "PROCESSING",
    "REQUIRES_ACTION",
    "REQUIRES_CONFIRMATION",
    "REQUIRES_CAPTURE",
    "SOMETHING_NEW",
  ])
    expect(giftCardPaid(status), status).toBeUndefined();
});

test.each(["REQUIRES_ACTION", "SOMETHING_NEW"])(
  "a payment that stands at %s is never said to be uncharged",
  async (status) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      backend(status);
      shop({ purchase: started.purchaseId, phone: "(217) 555-0100" });
      expect(
        await screen.findByText(/You don't need to pay again/),
      ).toBeVisible();
      await vi.advanceTimersByTimeAsync(purchasePatienceMs + 10_000);
      expect(
        await screen.findByRole("heading", { name: /not confirmed yet/ }),
      ).toBeVisible();
      expect(screen.getByRole("status")).toHaveTextContent("Don't pay again.");
      expect(screen.getByRole("status")).toHaveTextContent("(217) 555-0100");
      expect(screen.queryByText(/Nothing was charged/)).toBeNull();
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();

      // The bank answered meanwhile.
      backend("SUCCEEDED");
      fireEvent.click(screen.getByRole("button", { name: "Check again" }));
      expect(
        await screen.findByRole("heading", { name: "Thank you" }),
      ).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  },
);

test("a purchase that is not found is not said to be uncharged", async () => {
  server.use(
    http.get("*/api/v1/gift-card-purchases/gone", () =>
      HttpResponse.json({ status: 404, code: "NOT_FOUND" }, { status: 404 }),
    ),
  );
  shop({ purchase: "gone" });
  expect(
    await screen.findByRole("heading", { name: "Purchase not found" }),
  ).toBeVisible();
  expect(screen.queryByText(/Nothing was charged/)).toBeNull();
  await press("Buy a gift card");
  expect(screen.getByRole("form", { name: "Buy a gift card" })).toBeVisible();
});

test("a connection lost while paying asks how the payment stands", async () => {
  backend("SUCCEEDED");
  stripe.confirmPayment.mockResolvedValue({
    error: { type: "api_connection_error", message: "Network error." },
  });
  shop();
  await you();
  await press("Continue to payment");
  await userEvent.click(
    await screen.findByRole("button", { name: "Pay $50.00" }),
  );
  expect(
    await screen.findByRole("heading", { name: "Thank you" }),
  ).toBeVisible();
  expect(screen.queryByText(/Nothing was charged/)).toBeNull();
});

test("the balance of a card is there by its code, and an unknown one says so", async () => {
  let asked: unknown;
  server.use(
    http.post("*/api/v1/gift-cards/balance", async ({ request }) => {
      asked = await request.json();
      return HttpResponse.json({
        lastFour: "PQRS",
        balance: "12.40",
        currency: "USD",
        blocked: false,
      });
    }),
  );
  render(<GiftCardBalance />);
  await type("Gift card code", "abcdefghjkmnpqrs");
  await press("Check balance");
  expect(await screen.findByRole("status")).toHaveTextContent(
    "$12.40left on the card ending in PQRS",
  );
  expect(asked).toEqual({ code: "ABCD-EFGH-JKMN-PQRS" });

  server.use(
    http.post("*/api/v1/gift-cards/balance", () =>
      HttpResponse.json(
        { status: 404, code: "GIFT_CARD_NOT_FOUND" },
        { status: 404 },
      ),
    ),
  );
  await press("Check balance");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Gift card not found.",
  );
  expect(screen.queryByRole("status")).toBeNull();
});
