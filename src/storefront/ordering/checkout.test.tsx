import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Location } from "@/api/generated/model";
import { setAccessToken } from "@/api/http";
import { server } from "@/api/mock-server";
import type { Session } from "@/api/session";
import { Providers } from "@/lib/providers";
import type { Dish } from "@/storefront/site/dishes";
import { cartKey } from "./cart-store";
import { Checkout } from "./checkout";
import { attemptKeptForMs, idempotencyKeyFor } from "./order-attempt";
import { planKey } from "./order-plan";
import { couponMessage } from "./order-quote";

let session: Session = { status: "signedOut", ended: false };
vi.mock("@/api/session", () => ({
  useSession: () => session,
  profileChanged: () => {},
}));
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("./card-payment", () => ({
  CardPayment: ({
    orderId,
    card,
  }: {
    orderId: string;
    card?: {
      token?: string;
      amount: number;
      currency: string;
      wait?: boolean;
    };
  }) => (
    <p>
      Card form for {orderId}
      {card &&
        `, token ${card.token} for ${card.amount} ${card.currency}${card.wait ? ", waiting" : ""}`}
    </p>
  ),
}));
// Stripe's own script cannot run here. These stand in for its fields and
// record what the page asks of it.
const stripe = { createConfirmationToken: vi.fn() };
const elements = { submit: vi.fn() };
const loadStripe = vi.fn((..._asked: unknown[]) => Promise.resolve(stripe));
const elementsOptions: unknown[] = [];
/** The options of Stripe's card form and of its wallet buttons. */
const formOptions: Record<string, unknown> = {};
/** What the page does when a wallet's button is pressed, and after it. */
let wallet: {
  onClick?: (event: object) => Promise<void>;
  onConfirm?: (event: object) => Promise<void>;
  onCancel?: () => void;
};
const pressWallet = async () => {
  const event = { resolve: vi.fn(), reject: vi.fn() };
  await act(async () => wallet.onClick?.(event));
  return event;
};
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
    elementsOptions.push(options);
    return children;
  },
  PaymentElement: ({ options }: { options?: unknown }) => {
    formOptions.card = options;
    return <p>Card fields</p>;
  },
  ExpressCheckoutElement: (asked: Record<string, unknown>) => {
    formOptions.wallets = asked.options;
    wallet = asked as typeof wallet;
    return null;
  },
  useStripe: () => stripe,
  useElements: () => elements,
}));

afterEach(() => {
  setAccessToken(undefined);
  localStorage.clear();
  sessionStorage.clear();
  replace.mockClear();
  vi.clearAllMocks();
  elementsOptions.length = 0;
  session = { status: "signedOut", ended: false };
});

const dishes: Dish[] = [
  {
    id: "momo",
    name: "Chicken momo",
    soldOut: false,
    hasChoices: false,
    tags: [],
    groups: [],
    minQuantity: 1,
    maxQuantity: 99,
  },
];
const location: Location = {
  id: "loc",
  name: "Downtown",
  currency: "USD",
  address: { countryCode: "US" },
  paymentMethods: { online: true, cashOnPickup: true },
  tips: { enabled: true, percentages: [10, 15] },
};
const quoteBase = {
  currency: "USD",
  subtotal: "12.50",
  discount: "0.00",
  deliveryFee: "0.00",
  restaurantFee: "0.00",
  serviceFee: "0.00",
  tax: "1.03",
  tip: "0.00",
  total: "13.53",
};

type Sent = { body: Record<string, unknown>; key: string | null };
function backend({
  quote = () => HttpResponse.json(quoteBase),
  order = () =>
    HttpResponse.json(
      {
        id: "order-1",
        orderNumber: "A-7",
        payment: "CASH_DUE",
        totals: { total: "13.53", currency: "USD" },
      },
      { status: 201 },
    ),
}: {
  quote?: (body: Record<string, unknown>) => Response;
  order?: (sent: Sent) => Response;
} = {}) {
  const quotes: Record<string, unknown>[] = [];
  const orders: Sent[] = [];
  server.use(
    http.get("*/api/v1/loyalty/me", () =>
      HttpResponse.json({ programEnabled: true, status: "NOT_JOINED" }),
    ),
    http.get("*/api/v1/loyalty/me/rewards", () =>
      HttpResponse.json({ rewards: [] }),
    ),
    http.get("*/api/v1/loyalty/program", () =>
      HttpResponse.json({ enabled: true }),
    ),
    http.post("*/api/v1/locations/loc/cart-check", async ({ request }) => {
      const body = (await request.json()) as {
        lines: { itemId: string; quantity: number }[];
      };
      return HttpResponse.json({
        lines: body.lines.map((line) => ({
          itemId: line.itemId,
          itemName: "Steamed chicken momo",
          quantity: line.quantity,
          lineTotal: { amount: "12.50", currency: "USD" },
          choices: [{ choiceName: "Steamed" }, { choiceName: "Extra achar" }],
        })),
      });
    }),
    http.post("*/api/v1/locations/loc/order-quotes", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      quotes.push(body);
      return quote(body);
    }),
    http.post("*/api/v1/locations/loc/orders", async ({ request }) => {
      const sent = {
        body: (await request.json()) as Record<string, unknown>,
        key: request.headers.get("Idempotency-Key"),
      };
      orders.push(sent);
      return order(sent);
    }),
  );
  return { quotes, orders };
}
function show(props: Partial<Parameters<typeof Checkout>[0]> = {}) {
  localStorage.setItem(
    cartKey("loc"),
    JSON.stringify({
      v: 1,
      savedAt: Date.now(),
      lines: [{ key: "a", itemId: "momo", choiceIds: [], quantity: 1 }],
    }),
  );
  render(
    <Providers>
      <Checkout dishes={dishes} location={location} {...props} />
    </Providers>,
  );
  return userEvent.setup();
}
const fill = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(screen.getByLabelText("Full name"), "Asha Rai");
  await user.type(screen.getByLabelText("Email"), "asha@example.test");
  await user.type(screen.getByLabelText("Mobile number"), "+12175550123");
};
const pay = () => screen.getByRole("button", { name: /Continue to payment/ });

describe("checkout", () => {
  it("shows every part of the server's price, and only the parts charged", async () => {
    backend({
      quote: () =>
        HttpResponse.json({ ...quoteBase, serviceFee: "0.79", total: "14.32" }),
    });
    show();
    expect(await screen.findByTestId("total")).toHaveTextContent("$14.32");
    expect(screen.getByText("Service fee")).toBeVisible();
    expect(screen.getByText("$0.79")).toBeVisible();
    expect(screen.getByText("Tax")).toBeVisible();
    expect(screen.queryByText("Delivery fee")).toBeNull();
    expect(screen.queryByText("Discount")).toBeNull();
    expect(pay()).toHaveTextContent("$14.32");
  });

  it("keeps the order button closed until the order has a price", async () => {
    backend({ quote: () => HttpResponse.json({}, { status: 500 }) });
    show();
    expect(pay()).toBeDisabled();
    expect(
      await screen.findByText(/Your total couldn't be loaded/),
    ).toBeVisible();
    expect(pay()).toBeDisabled();
  });

  it("offers only the ways to pay the location takes", async () => {
    backend();
    show({
      location: { ...location, paymentMethods: { cashOnPickup: true } },
    });
    expect(screen.getAllByRole("radio")).toHaveLength(1);
    expect(screen.getByRole("radio", { name: "Pay at pickup" })).toBeChecked();
    expect(
      await screen.findByRole("button", { name: /Place pickup order/ }),
    ).toBeVisible();
  });

  it("has no tip field when the location takes no tips", () => {
    backend();
    show({ location: { ...location, tips: { enabled: false } } });
    expect(screen.queryByRole("group", { name: "Add a tip" })).toBeNull();
    expect(screen.queryByLabelText(/tip/i)).toBeNull();
  });

  it("offers each of the location's percentages with its amount, and sends the one picked", async () => {
    const { quotes } = backend({
      quote: (body) =>
        HttpResponse.json(
          body.tip
            ? { ...quoteBase, tip: String(body.tip), total: "15.41" }
            : quoteBase,
        ),
    });
    const user = show();
    await screen.findByTestId("total");
    const tips = screen.getByRole("group", { name: "Add a tip" });
    // 10% and 15% of the $12.50 subtotal, to the cent.
    expect(
      within(tips)
        .getAllByRole("button")
        .map((one) => one.textContent),
    ).toEqual(["10%$1.25", "15%$1.88", "Other"]);
    // Nothing is picked for the guest.
    for (const one of within(tips).getAllByRole("button"))
      expect(one).toHaveAttribute("aria-pressed", "false");

    await user.click(within(tips).getByRole("button", { name: /15%/ }));
    await waitFor(() => expect(quotes.at(-1)).toMatchObject({ tip: "1.88" }));
    expect(within(tips).getByRole("button", { name: /15%/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // The server's own tip is what the price shows, named with the share.
    expect(await screen.findByText("Tip · 15%")).toBeVisible();

    // Pressing it again takes the tip off.
    await user.click(within(tips).getByRole("button", { name: /15%/ }));
    await waitFor(() => expect(quotes.at(-1)).not.toHaveProperty("tip"));
    expect(screen.queryByText(/^Tip/)).toBeNull();
  });

  it("types the amount itself when the location lists no percentages", async () => {
    const { quotes } = backend();
    const user = show({
      location: { ...location, tips: { enabled: true, percentages: [] } },
    });
    await screen.findByTestId("total");
    await user.type(screen.getByLabelText(/Add a tip/), "3");
    await waitFor(() => expect(quotes.at(-1)).toMatchObject({ tip: "3" }));
  });

  it("sends the tip as typed and prices the order again", async () => {
    const { quotes } = backend();
    const user = show();
    await screen.findByTestId("total");
    await user.click(screen.getByRole("button", { name: "Other" }));
    // Other opens the amount, ready to type.
    expect(screen.getByLabelText(/Tip amount/)).toHaveFocus();
    await user.type(screen.getByLabelText(/Tip amount/), "2.5");
    await waitFor(() => expect(quotes.at(-1)).toMatchObject({ tip: "2.5" }));
    await user.clear(screen.getByLabelText(/Tip amount/));
    await user.type(screen.getByLabelText(/Tip amount/), "abc");
    await user.tab();
    expect(await screen.findByText(/Enter an amount/)).toBeVisible();
  });

  it("explains a refused promo code and takes no order", async () => {
    const { orders } = backend({
      quote: (body) =>
        body.couponCode
          ? HttpResponse.json({ code: "COUPON_NOT_VALID" }, { status: 422 })
          : HttpResponse.json(quoteBase),
    });
    const user = show();
    await screen.findByTestId("total");
    await user.type(screen.getByRole("textbox", { name: "Promo code" }), "old");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(
      await screen.findByText("That code isn't active right now."),
    ).toBeVisible();
    expect(pay()).toBeDisabled();
    expect(orders).toEqual([]);
  });

  it("sends a signed-in customer's order without guest details", async () => {
    const { orders } = backend();
    session = {
      status: "signedIn",
      profile: {
        id: "c1",
        name: "Asha Rai",
        email: "asha@example.test",
        roles: ["CUSTOMER"],
      },
    };
    const user = show({
      location: { ...location, paymentMethods: { cashOnPickup: true } },
    });
    expect(screen.getByText("Asha Rai")).toBeVisible();
    expect(screen.getByText("asha@example.test")).toBeVisible();
    expect(screen.getByText(/signed in as Asha/)).toBeVisible();
    expect(screen.queryByLabelText("Full name")).toBeNull();
    await screen.findByTestId("total");
    await user.click(
      screen.getByRole("button", { name: /Place pickup order/ }),
    );
    await waitFor(() => expect(orders).toHaveLength(1));
    expect(orders[0].body).not.toHaveProperty("guest");
  });

  describe("a signed-in customer's phone number", () => {
    const signIn = (phone?: string) => {
      session = {
        status: "signedIn",
        profile: {
          id: "c1",
          name: "Asha Rai",
          email: "asha@example.test",
          roles: ["CUSTOMER"],
          phone,
        },
      };
    };
    /** The account on the backend: what was sent to change it, and when. */
    function account(status = 200) {
      const changes: { body: unknown; version: string | null }[] = [];
      server.use(
        http.get("*/api/v1/me", () =>
          HttpResponse.json({ id: "c1" }, { headers: { ETag: '"7"' } }),
        ),
        http.patch("*/api/v1/me", async ({ request }) => {
          changes.push({
            body: await request.json(),
            version: request.headers.get("If-Match"),
          });
          return HttpResponse.json({ id: "c1" }, { status });
        }),
      );
      return changes;
    }
    const cash = {
      location: { ...location, paymentMethods: { cashOnPickup: true } },
    };
    const field = () => screen.getByLabelText("Mobile number (optional)");
    const placeOrder = async (user: ReturnType<typeof userEvent.setup>) => {
      await screen.findByTestId("total");
      await user.click(
        screen.getByRole("button", { name: /Place pickup order/ }),
      );
    };

    it("is saved to an account that has none, before the order", async () => {
      const changes = account();
      let savedFirst = false;
      const { orders } = backend({
        order: () => {
          savedFirst = changes.length === 1;
          return HttpResponse.json(
            { id: "order-1", orderNumber: "A-7", payment: "CASH_DUE" },
            { status: 201 },
          );
        },
      });
      signIn();
      const user = show(cash);
      await user.type(field(), "(217) 555-0123");
      await placeOrder(user);
      await waitFor(() => expect(orders).toHaveLength(1));
      expect(savedFirst).toBe(true);
      expect(changes).toEqual([
        { body: { phone: "+12175550123" }, version: '"7"' },
      ]);
      expect(orders[0].body).not.toHaveProperty("guest");
    });

    it("can be left out", async () => {
      const changes = account();
      const { orders } = backend();
      signIn();
      const user = show(cash);
      expect(field()).toBeVisible();
      await placeOrder(user);
      await waitFor(() => expect(orders).toHaveLength(1));
      expect(changes).toEqual([]);
    });

    it("is said to be wrong before anything is sent", async () => {
      const changes = account();
      const { orders } = backend();
      signIn();
      const user = show(cash);
      await user.type(field(), "555");
      await placeOrder(user);
      expect(await screen.findByText(/That number is too short/)).toBeVisible();
      expect(field()).toHaveAttribute("aria-invalid", "true");
      expect(changes).toEqual([]);
      expect(orders).toEqual([]);
    });

    it("never costs the order when it cannot be saved", async () => {
      const changes = account(500);
      const { orders } = backend();
      signIn();
      const user = show(cash);
      await user.type(field(), "(217) 555-0123");
      await placeOrder(user);
      await waitFor(() => expect(orders).toHaveLength(1));
      expect(changes).toHaveLength(1);
    });

    it("is shown, and not asked for, when the account has one", async () => {
      const changes = account();
      const { orders } = backend();
      signIn("+12175550123");
      const user = show(cash);
      expect(screen.getByText("(217) 555-0123")).toBeVisible();
      expect(screen.queryByLabelText(/Mobile number/)).toBeNull();
      await placeOrder(user);
      await waitFor(() => expect(orders).toHaveLength(1));
      expect(changes).toEqual([]);
    });
  });

  it.each(["STAFF", "MANAGER", "OWNER"] as const)(
    "takes an order from someone signed in as %s as a guest's, without their sign-in",
    async (role) => {
      const { quotes, orders } = backend();
      // As the backend: only customers and guests may order.
      const signIns: (string | null)[] = [];
      server.use(
        http.post("*/api/v1/locations/loc/:what", ({ request, params }) => {
          if (params.what === "cart-check") return undefined;
          const signIn = request.headers.get("Authorization");
          signIns.push(signIn);
          return signIn
            ? HttpResponse.json({ code: "ACCESS_DENIED" }, { status: 403 })
            : undefined;
        }),
      );
      setAccessToken("a-staff-token");
      session = {
        status: "signedIn",
        profile: { id: "s1", name: "Pat Owner", roles: [role] },
      };
      const user = show({
        location: { ...location, paymentMethods: { cashOnPickup: true } },
      });
      expect(await screen.findByTestId("total")).toHaveTextContent("$13.53");
      expect(screen.getByRole("button", { name: /10%/ })).toBeEnabled();
      expect(screen.getByText(/ordering as a guest/)).toBeVisible();
      expect(screen.queryByText(/signed in as Pat/)).toBeNull();
      expect(screen.queryByText(/Have an account/)).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
      await fill(user);
      await user.click(
        screen.getByRole("button", { name: /Place pickup order/ }),
      );
      await waitFor(() => expect(orders).toHaveLength(1));
      expect(orders[0].body).toMatchObject({
        guest: { name: "Asha Rai", phone: "+12175550123" },
      });
      expect(quotes.length).toBeGreaterThan(0);
      expect(new Set(signIns)).toEqual(new Set([null]));
    },
  );

  it("does not blame the dishes for a refusal that is not about them", async () => {
    backend({
      quote: () =>
        HttpResponse.json({ code: "ACCESS_DENIED" }, { status: 403 }),
    });
    show();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Your sign-in couldn't be checked/);
    expect(
      within(alert).queryByRole("link", { name: "Change your order" }),
    ).toBeNull();
  });

  it("lets the browser fill the details in, with the right keyboards", async () => {
    backend();
    show();
    expect(screen.getByLabelText("Full name")).toHaveAttribute(
      "autocomplete",
      "name",
    );
    expect(screen.getByLabelText("Email")).toHaveAttribute("type", "email");
    expect(screen.getByLabelText("Email")).toHaveAttribute(
      "autocomplete",
      "email",
    );
    expect(screen.getByLabelText("Mobile number")).toHaveAttribute(
      "type",
      "tel",
    );
    await userEvent.click(screen.getByRole("button", { name: "Other" }));
    expect(screen.getByLabelText(/Tip amount/)).toHaveAttribute(
      "inputmode",
      "decimal",
    );
  });

  it("links the restaurant's terms and privacy above the button", async () => {
    backend();
    show({
      legal: {
        termsUrl: "https://example.test/terms",
        privacyUrl: "https://example.test/privacy",
      },
    });
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute(
      "href",
      "https://example.test/terms",
    );
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toBeVisible();
  });

  it("says what is missing before anything is sent", async () => {
    const { orders } = backend();
    const user = show();
    await screen.findByTestId("total");
    await user.click(pay());
    expect(await screen.findByText("Enter your name")).toBeVisible();
    expect(screen.getByText("Enter an email address")).toBeVisible();
    expect(screen.getByLabelText("Full name")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(orders).toEqual([]);
  });

  it("puts a server field error on its field and moves focus there", async () => {
    backend({
      order: () =>
        HttpResponse.json(
          {
            code: "VALIDATION_FAILED",
            errors: [
              {
                field: "guest.phone",
                message: 'must match "\\+[1-9][0-9]{6,14}"',
              },
            ],
          },
          { status: 400 },
        ),
    });
    const user = show();
    await screen.findByTestId("total");
    await fill(user);
    await user.click(pay());
    // The server's rule is for programmers: the guest gets plain words.
    expect(
      await screen.findByText("Enter a valid phone number."),
    ).toBeVisible();
    expect(screen.queryByText(/must match/)).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByLabelText("Mobile number")).toHaveFocus(),
    );
  });

  it("sends a number typed the usual way in its full form", async () => {
    const { orders } = backend();
    const user = show();
    await screen.findByTestId("total");
    await user.type(screen.getByLabelText("Full name"), "Asha Rai");
    await user.type(screen.getByLabelText("Email"), "asha@example.test");
    await user.type(screen.getByLabelText("Mobile number"), "(217) 555-0123");
    await user.click(pay());
    await waitFor(() => expect(orders).toHaveLength(1));
    expect(orders[0].body).toMatchObject({
      guest: { phone: "+12175550123" },
    });
  });

  it("catches a number that is too short before anything is sent", async () => {
    const { orders } = backend();
    const user = show();
    await screen.findByTestId("total");
    await user.type(screen.getByLabelText("Full name"), "Asha Rai");
    await user.type(screen.getByLabelText("Email"), "asha@example.test");
    await user.type(screen.getByLabelText("Mobile number"), "484753294");
    await user.click(pay());
    expect(
      await screen.findByText(
        "That number is too short. Enter the full number with area code, such as (201) 555-0123.",
      ),
    ).toBeVisible();
    expect(screen.getByLabelText("Mobile number")).toHaveFocus();
    expect(orders).toEqual([]);
  });

  it("places the order once, with the guest's details, and takes the card payment here", async () => {
    const { orders } = backend({
      order: () =>
        HttpResponse.json(
          {
            id: "order-1",
            orderNumber: "A-7",
            payment: "AWAITING_CARD_PAYMENT",
            totals: { total: "13.53", currency: "USD" },
          },
          { status: 201 },
        ),
    });
    const user = show();
    await screen.findByTestId("total");
    await fill(user);
    await user.click(
      screen.getByRole("button", { name: "+ Add a note for the kitchen" }),
    );
    await user.type(
      screen.getByLabelText("Note for the kitchen"),
      "Ring the bell",
    );
    await user.click(pay());
    expect(await screen.findByText("Order A-7 is ready to pay")).toBeVisible();
    expect(screen.getByText("Card form for order-1")).toBeVisible();
    expect(screen.getByText("$13.53")).toBeVisible();
    expect(orders).toHaveLength(1);
    expect(orders[0].body).toEqual({
      fulfillment: "PICKUP",
      lines: [{ itemId: "momo", choiceIds: [], quantity: 1 }],
      paymentMethod: "ONLINE",
      guest: {
        name: "Asha Rai",
        email: "asha@example.test",
        phone: "+12175550123",
      },
      specialInstructions: "Ring the bell",
    });
    expect(orders[0].key).toMatch(/^[0-9a-f-]{36}$/);
    // The order exists, so the cart is empty.
    expect(localStorage.getItem(cartKey("loc"))).toBeNull();
    // What is kept for a reload holds no guest details.
    expect(sessionStorage.getItem("dishpatch.checkout.placed")).not.toMatch(
      /Asha|example\.test|5550123/,
    );
  });

  it.each([
    ["PAID", "starts the next order after a paid one"],
    ["AWAITING_CARD_PAYMENT", "comes back to an order still to be paid"],
  ])(
    "with dishes in the cart and a kept order that is %s, %s",
    async (payment) => {
      backend();
      sessionStorage.setItem(
        "dishpatch.checkout.placed",
        JSON.stringify({
          id: "order-1",
          orderNumber: "A-7",
          payment,
          locationId: "loc",
          at: Date.now(),
        }),
      );
      const user = show();
      if (payment === "PAID") {
        expect(await screen.findByTestId("total")).toHaveTextContent("$13.53");
        expect(screen.queryByText(/Order A-7/)).toBeNull();
      } else {
        expect(
          await screen.findByText("Order A-7 is ready to pay"),
        ).toBeVisible();
        // It never stands in the way of the next one.
        await user.click(
          screen.getByRole("button", { name: "Check out your cart instead" }),
        );
        expect(await screen.findByTestId("total")).toHaveTextContent("$13.53");
        expect(screen.queryByText(/Order A-7/)).toBeNull();
      }
    },
  );

  it.each([
    ["another customer's", { customer: "c2" }, true],
    ["from hours ago", { at: Date.now() - 2 * 60 * 60 * 1000 }, true],
    ["of a version that kept no time", { at: undefined }, true],
    ["another location's", { locationId: "other" }, false],
  ])("shows no order that is %s", async (_which, change, forgotten) => {
    backend();
    sessionStorage.setItem(
      "dishpatch.checkout.placed",
      JSON.stringify({
        id: "order-1",
        orderNumber: "A-7",
        payment: "AWAITING_CARD_PAYMENT",
        guestToken: "link-1",
        locationId: "loc",
        at: Date.now(),
        ...change,
      }),
    );
    show();
    expect(await screen.findByTestId("total")).toHaveTextContent("$13.53");
    expect(screen.queryByText(/Order A-7/)).toBeNull();
    expect(sessionStorage.getItem("dishpatch.checkout.placed") === null).toBe(
      forgotten,
    );
  });

  it("says so before payment when the placed total differs from the quote", async () => {
    backend({
      order: () =>
        HttpResponse.json(
          {
            id: "order-1",
            orderNumber: "A-7",
            payment: "AWAITING_CARD_PAYMENT",
            totals: { total: "14.10", currency: "USD" },
          },
          { status: 201 },
        ),
    });
    const user = show();
    await screen.findByTestId("total");
    await fill(user);
    await user.click(pay());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The total changed while you were checking out. It is now $14.10.",
    );
  });

  it("uses the same key when the same order is sent again after a failure", async () => {
    let fail = true;
    const { orders } = backend({
      order: () => {
        if (fail) {
          fail = false;
          return HttpResponse.json({ title: "Busy" }, { status: 503 });
        }
        return HttpResponse.json(
          {
            id: "o",
            orderNumber: "A-8",
            payment: "CASH_DUE",
            guestToken: "link-8",
          },
          { status: 201 },
        );
      },
    });
    const user = show();
    await screen.findByTestId("total");
    await fill(user);
    await user.click(pay());
    await waitFor(() => expect(orders).toHaveLength(1));
    // A failed order leaves no guest details in the tab's storage.
    expect(sessionStorage.getItem("dishpatch.checkout.attempt")).not.toMatch(
      /Asha|example\.test|5550123/,
    );
    await waitFor(() => expect(pay()).toBeEnabled());
    await user.click(pay());
    // A cash order has nothing to pay: straight to the order's own page.
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith("/orders/lookup?token=link-8"),
    );
    expect(screen.getByRole("status")).toHaveTextContent("Order received");
    expect(orders[1].key).toBe(orders[0].key);
    // The order's link is not kept in the tab.
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("link-8");
  });
  it("shows each line as the server has it: name, choices and price", async () => {
    backend();
    show();
    expect(await screen.findByText("1 × Steamed chicken momo")).toBeVisible();
    expect(screen.getByText("Steamed · Extra achar")).toBeVisible();
    expect(screen.getByText("$12.50")).toBeVisible();
    expect(screen.getByRole("link", { name: "Edit order" })).toHaveAttribute(
      "href",
      "/cart",
    );
    expect(
      screen.getByText(/Pickup from Downtown · checking out as a guest/),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: /Show order · 1 item/ }),
    ).toBeVisible();
  });

  it("shows an applied code with a way to remove it", async () => {
    const { quotes } = backend({
      quote: (body) =>
        HttpResponse.json(
          body.couponCode
            ? { ...quoteBase, discount: "1.25", total: "12.28" }
            : quoteBase,
        ),
    });
    const user = show();
    await screen.findByTestId("total");
    await user.type(
      screen.getByRole("textbox", { name: "Promo code" }),
      "MOMO10",
    );
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("MOMO10")).toBeVisible();
    expect(screen.getByText("Discount")).toBeVisible();
    await user.click(
      screen.getByRole("button", { name: "Remove the promo code" }),
    );
    await waitFor(() => expect(quotes.at(-1)).not.toHaveProperty("couponCode"));
    expect(screen.getByRole("textbox", { name: "Promo code" })).toHaveValue("");
  });

  it("offers pickup only where the location does not deliver", () => {
    backend();
    show();
    expect(screen.queryByRole("radio", { name: "Delivery" })).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Pickup details" }),
    ).toBeVisible();
  });

  const delivers: Location = {
    ...location,
    acceptsDelivery: true,
    address: { line1: "1 Main Street", countryCode: "US" },
    paymentMethods: { cashOnPickup: true, cashOnDelivery: true },
  };
  const typeAddress = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(screen.getByLabelText("Street address"), "18 Linden Court");
    await user.type(screen.getByLabelText("City"), "Springfield");
    await user.type(screen.getByLabelText("State"), "IL");
    await user.type(screen.getByLabelText("ZIP code"), "62704");
    await user.click(screen.getByRole("button", { name: "Check address" }));
  };

  it("checks a delivery address, then prices and places the delivery", async () => {
    const { quotes, orders } = backend({
      quote: (body) =>
        HttpResponse.json(
          body.fulfillment === "DELIVERY"
            ? { ...quoteBase, deliveryFee: "3.99", total: "17.52" }
            : quoteBase,
        ),
    });
    const checks: unknown[] = [];
    server.use(
      http.post(
        "*/api/v1/locations/loc/delivery-check",
        async ({ request }) => {
          checks.push(await request.json());
          return HttpResponse.json({
            deliverable: true,
            deliveryFee: { amount: "3.99", currency: "USD" },
            minOrderAmount: { amount: "10.00", currency: "USD" },
          });
        },
      ),
    );
    const user = show({ location: delivers });
    await user.click(screen.getByRole("radio", { name: "Delivery" }));
    expect(
      screen.getByRole("heading", { name: "Delivery details" }),
    ).toBeVisible();
    // No price, and no order, until the location has agreed to the address.
    expect(
      screen.getByText("Enter your delivery address to see the total."),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: /Place delivery order/ }),
    ).toBeDisabled();
    await typeAddress(user);
    expect(
      await screen.findByText(
        /Delivery fee \$3\.99\. Minimum order \$10\.00\./,
      ),
    ).toBeVisible();
    const address = {
      line1: "18 Linden Court",
      city: "Springfield",
      region: "IL",
      postalCode: "62704",
      countryCode: "US",
    };
    expect(checks).toEqual([{ address }]);
    await waitFor(() =>
      expect(screen.getByTestId("total")).toHaveTextContent("$17.52"),
    );
    expect(quotes.at(-1)).toMatchObject({
      fulfillment: "DELIVERY",
      paymentMethod: "CASH_ON_DELIVERY",
      delivery: { address },
    });
    expect(screen.getByText("Delivery fee")).toBeVisible();
    await user.type(
      screen.getByLabelText("Drop-off instructions (optional)"),
      "Buzzer 4",
    );
    await fill(user);
    await user.click(
      screen.getByRole("button", { name: /Place delivery order/ }),
    );
    await waitFor(() => expect(orders).toHaveLength(1));
    expect(orders[0].body).toMatchObject({
      fulfillment: "DELIVERY",
      delivery: { address, instructions: "Buzzer 4" },
    });
  });

  it("says when an address is outside the delivery area and offers pickup", async () => {
    backend();
    server.use(
      http.post("*/api/v1/locations/loc/delivery-check", () =>
        HttpResponse.json({
          deliverable: false,
          reason: "OUTSIDE_DELIVERY_ZONES",
        }),
      ),
    );
    const user = show({ location: delivers });
    await user.click(screen.getByRole("radio", { name: "Delivery" }));
    await typeAddress(user);
    expect(
      await screen.findByText("That address is outside the delivery area."),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "switch to pickup" }));
    expect(screen.getByRole("radio", { name: "Pickup" })).toBeChecked();
    expect(await screen.findByTestId("total")).toHaveTextContent("$13.53");
  });

  it("offers a signed-in customer their saved addresses", async () => {
    backend();
    session = {
      status: "signedIn",
      profile: {
        id: "c1",
        name: "Asha Rai",
        email: "asha@example.test",
        roles: ["CUSTOMER"],
      },
    };
    const checks: unknown[] = [];
    server.use(
      http.get("*/api/v1/me/addresses", ({ request }) => {
        // As many as the account's own page shows.
        expect(new URL(request.url).searchParams.get("size")).toBe("50");
        return HttpResponse.json({
          content: [
            {
              id: "home",
              label: "Home",
              line1: "18 Linden Court",
              line2: "Apartment 4",
              city: "Springfield",
              region: "IL",
              postalCode: "62704",
              countryCode: "US",
              instructions: "Leave at the door",
              isDefault: true,
            },
          ],
        });
      }),
      http.post(
        "*/api/v1/locations/loc/delivery-check",
        async ({ request }) => {
          checks.push(await request.json());
          return HttpResponse.json({ deliverable: true });
        },
      ),
    );
    const user = show({ location: delivers });
    await user.click(screen.getByRole("radio", { name: "Delivery" }));
    expect(await screen.findByRole("radio", { name: /Home/ })).toBeChecked();
    expect(await screen.findByText("We deliver here.")).toBeVisible();
    expect(checks).toHaveLength(1);
    expect(
      screen.getByLabelText("Drop-off instructions (optional)"),
    ).toHaveValue("Leave at the door");
    // The note belongs to that address: a new address starts with none.
    await user.click(screen.getByRole("radio", { name: "New address" }));
    expect(
      screen.getByLabelText("Drop-off instructions (optional)"),
    ).toHaveValue("");
  });

  it("orders for a later time the location offers", async () => {
    const { quotes } = backend();
    const asked: string[] = [];
    server.use(
      http.get("*/api/v1/locations/loc/order-times", ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json({
          date: "2026-03-14",
          lastDate: "2026-03-16",
          timeZone: "America/Chicago",
          times: ["2026-03-14T23:30:00Z", "2026-03-15T00:00:00Z"],
        });
      }),
    );
    const user = show({
      now: new Date("2026-03-14T18:00:00Z"),
      location: {
        ...location,
        timeZone: "America/Chicago",
        pickupPreparationMinutes: 20,
        scheduledOrders: { enabled: true, daysAhead: 2 },
      },
    });
    expect(screen.getByText("As soon as possible")).toBeVisible();
    expect(screen.getByText("Ready in about 20 minutes")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Change the time" }));
    const half = await screen.findByRole("button", { name: "6:30 pm" });
    expect(asked[0]).toBe("?fulfillment=PICKUP&date=2026-03-14");
    // Today and the two days after it, and no other.
    const day = (name: string) =>
      screen.getByRole("button", { name: new RegExp(`${name}, 2026`) });
    expect(day("March 13")).toBeDisabled();
    for (const one of ["March 14", "March 15", "March 16"])
      expect(day(one)).toBeEnabled();
    expect(day("March 17")).toBeDisabled();
    expect(screen.getByRole("button", { name: "7:00 pm" })).toBeVisible();
    await user.click(half);
    // The keyboard is back where it was.
    expect(
      screen.getByRole("button", { name: "Change the time" }),
    ).toHaveFocus();
    expect(screen.getByText("Today, 6:30 pm")).toBeVisible();
    await waitFor(() =>
      expect(quotes.at(-1)).toMatchObject({
        requestedTime: "2026-03-14T23:30:00Z",
      }),
    );
  });

  it("changes a chosen time, starting on its own day, and goes back to as soon as possible", async () => {
    const { quotes } = backend();
    server.use(
      http.get("*/api/v1/locations/loc/order-times", ({ request }) => {
        const date = new URL(request.url).searchParams.get("date");
        return HttpResponse.json({
          date,
          lastDate: "2026-03-16",
          timeZone: "America/Chicago",
          times: [`${date}T23:00:00Z`, `${date}T23:30:00Z`],
        });
      }),
    );
    // Chosen on the menu, before checkout opened.
    sessionStorage.setItem(
      planKey("loc"),
      JSON.stringify({
        fulfillment: "PICKUP",
        requestedTime: "2026-03-15T23:00:00Z",
      }),
    );
    const user = show({
      now: new Date("2026-03-14T18:00:00Z"),
      location: {
        ...location,
        timeZone: "America/Chicago",
        scheduledOrders: { enabled: true, daysAhead: 2 },
      },
    });
    const change = screen.getByRole("button", { name: "Change the time" });
    expect(screen.getByText("Tomorrow, 6:00 pm")).toBeVisible();
    await user.click(change);
    expect(
      screen.getByRole("button", { name: /March 15, 2026, selected/ }),
    ).toBeVisible();
    expect(
      await screen.findByRole("button", { name: "6:00 pm", pressed: true }),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "6:30 pm" }));
    expect(screen.getByText("Tomorrow, 6:30 pm")).toBeVisible();
    await waitFor(() =>
      expect(quotes.at(-1)).toMatchObject({
        requestedTime: "2026-03-15T23:30:00Z",
      }),
    );

    await user.click(change);
    await user.click(
      screen.getByRole("button", {
        name: "Order ASAP instead",
      }),
    );
    expect(screen.getByText("As soon as possible")).toBeVisible();
    await waitFor(() =>
      expect(quotes.at(-1)).not.toHaveProperty("requestedTime"),
    );
  });

  it("lets the time go with the order, so the next one is for as soon as possible", async () => {
    const { orders } = backend();
    const requestedTime = "2026-03-15T23:00:00Z";
    sessionStorage.setItem(
      planKey("loc"),
      JSON.stringify({ fulfillment: "PICKUP", requestedTime }),
    );
    const user = show({
      now: new Date("2026-03-14T18:00:00Z"),
      location: {
        ...location,
        timeZone: "America/Chicago",
        paymentMethods: { cashOnPickup: true },
        scheduledOrders: { enabled: true, daysAhead: 2 },
      },
    });
    expect(screen.getByText("Tomorrow, 6:00 pm")).toBeVisible();
    await screen.findByTestId("total");
    await fill(user);
    await user.click(
      screen.getByRole("button", { name: /Place pickup order/ }),
    );
    await waitFor(() => expect(orders).toHaveLength(1));
    expect(orders[0].body).toMatchObject({ requestedTime });
    await waitFor(() =>
      expect(JSON.parse(sessionStorage.getItem(planKey("loc")) ?? "")).toEqual({
        fulfillment: "PICKUP",
      }),
    );
  });

  it.each([
    ["as soon as possible", {}],
    ["a later time", { requestedTime: "2026-03-15T23:00:00Z" }],
  ])(
    "lets the promo code go with an order for %s, so the next one has none",
    async (_when, time) => {
      const { orders } = backend();
      sessionStorage.setItem(
        planKey("loc"),
        JSON.stringify({
          fulfillment: "PICKUP",
          couponCode: "MOMO10",
          ...time,
        }),
      );
      const user = show({
        now: new Date("2026-03-14T18:00:00Z"),
        location: {
          ...location,
          timeZone: "America/Chicago",
          paymentMethods: { cashOnPickup: true },
          scheduledOrders: { enabled: true, daysAhead: 2 },
        },
      });
      await screen.findByTestId("total");
      await fill(user);
      await user.click(
        screen.getByRole("button", { name: /Place pickup order/ }),
      );
      await waitFor(() => expect(orders).toHaveLength(1));
      expect(orders[0].body).toMatchObject({ couponCode: "MOMO10", ...time });
      await waitFor(() =>
        expect(
          JSON.parse(sessionStorage.getItem(planKey("loc")) ?? ""),
        ).toEqual({
          fulfillment: "PICKUP",
        }),
      );
    },
  );

  it("keeps the promo code when the order is refused", async () => {
    const { orders } = backend({
      order: () =>
        HttpResponse.json({ code: "LOCATION_CLOSED" }, { status: 422 }),
    });
    const plan = { fulfillment: "PICKUP", couponCode: "MOMO10" };
    sessionStorage.setItem(planKey("loc"), JSON.stringify(plan));
    const user = show({
      location: { ...location, paymentMethods: { cashOnPickup: true } },
    });
    await screen.findByTestId("total");
    await fill(user);
    await user.click(
      screen.getByRole("button", { name: /Place pickup order/ }),
    );
    await waitFor(() => expect(orders).toHaveLength(1));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(JSON.parse(sessionStorage.getItem(planKey("loc")) ?? "")).toEqual(
      plan,
    );
  });

  it("has no way to pick a later time where the location takes none", () => {
    backend();
    show();
    expect(
      screen.queryByRole("button", { name: "Change the time" }),
    ).toBeNull();
  });

  it("lets a member use a reward that fits, and explains a refusal", async () => {
    const { quotes } = backend({
      quote: (body) =>
        body.rewardId
          ? HttpResponse.json(
              { code: "LOYALTY_REWARD_UNAVAILABLE" },
              { status: 422 },
            )
          : HttpResponse.json(quoteBase),
    });
    session = {
      status: "signedIn",
      profile: {
        id: "c1",
        name: "Asha Rai",
        email: "asha@example.test",
        roles: ["CUSTOMER"],
      },
    };
    let reads = 0;
    server.use(
      http.get("*/api/v1/loyalty/me", () => {
        reads += 1;
        return HttpResponse.json({
          programEnabled: true,
          status: "JOINED",
          balance: 175,
          balanceValue: "5.00",
        });
      }),
      http.get("*/api/v1/loyalty/me/rewards", () =>
        HttpResponse.json({
          rewards: [
            {
              id: "r1",
              name: "Free chiya",
              type: "FREE_ITEM",
              pointsCost: 100,
              unlocked: true,
            },
            {
              id: "r2",
              name: "$10 off",
              type: "AMOUNT_OFF",
              amountOff: "10.00",
              pointsCost: 200,
              unlocked: false,
              reason: "NOT_ENOUGH_POINTS",
              pointsNeeded: 25,
            },
          ],
        }),
      ),
      http.get("*/api/v1/loyalty/program", () =>
        HttpResponse.json({
          enabled: true,
          pointsDiscountEnabled: true,
          redeemPoints: 50,
          redeemValue: "2.50",
          minRedeemPoints: 100,
        }),
      ),
    );
    const user = show();
    expect(await screen.findByText("175 points")).toBeVisible();
    expect(screen.getByText(/up to \$5\.00 off now/)).toBeVisible();
    expect(screen.getByRole("radio", { name: /\$10 off/ })).toBeDisabled();
    expect(screen.getByText(/25 points to go/)).toBeVisible();
    await user.click(screen.getByRole("radio", { name: /Free chiya/ }));
    expect(
      await screen.findByText("That reward can't be used on this order."),
    ).toBeVisible();
    expect(quotes.at(-1)).toMatchObject({ rewardId: "r1" });
    expect(pay()).toBeDisabled();
    // The points may be spent elsewhere by now: they are read again.
    await waitFor(() => expect(reads).toBe(2));
    // Points go in whole steps, and never together with a reward.
    await user.type(screen.getByLabelText("Or use points"), "120");
    expect(screen.getByRole("button", { name: "Use points" })).toBeDisabled();
    await user.clear(screen.getByLabelText("Or use points"));
    await user.type(screen.getByLabelText("Or use points"), "150");
    await user.click(screen.getByRole("button", { name: "Use points" }));
    await waitFor(() =>
      expect(quotes.at(-1)).toMatchObject({ redeemPoints: 150 }),
    );
    expect(quotes.at(-1)).not.toHaveProperty("rewardId");
  });

  it("tells a guest the points this order would earn, beside the way to sign in", async () => {
    backend({
      quote: () => HttpResponse.json({ ...quoteBase, pointsToEarn: 31 }),
    });
    show();
    expect(
      await screen.findByText(/and earn 31 points on this order\./),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Sign in" })).toBeVisible();
  });

  it("says nothing of points to a guest where the quote has none", async () => {
    backend();
    show();
    await screen.findByTestId("total");
    expect(screen.getByText(/to use your saved details\./)).toBeVisible();
    expect(screen.queryByText(/points/)).toBeNull();
  });

  it("tells a member the points this order earns, beside their balance", async () => {
    backend({
      quote: () => HttpResponse.json({ ...quoteBase, pointsToEarn: 1035 }),
    });
    session = {
      status: "signedIn",
      profile: {
        id: "c1",
        name: "Asha Rai",
        email: "asha@example.test",
        roles: ["CUSTOMER"],
      },
    };
    server.use(
      http.get("*/api/v1/loyalty/me", () =>
        HttpResponse.json({
          programEnabled: true,
          status: "JOINED",
          balance: 125,
          balanceValue: "0.00",
        }),
      ),
    );
    show();
    expect(await screen.findByText("125 points")).toBeVisible();
    expect(await screen.findByText(/This order earns 1,035\./)).toBeVisible();
    // Below one step the backend says nothing can be used, so no money shows.
    expect(screen.queryByText(/off now|worth \$/)).toBeNull();
  });

  it("shows nothing about rewards to a customer who has not joined", async () => {
    backend();
    session = {
      status: "signedIn",
      profile: {
        id: "c1",
        name: "Asha Rai",
        email: "asha@example.test",
        roles: ["CUSTOMER"],
      },
    };
    show();
    await screen.findByTestId("total");
    expect(screen.queryByText(/points/)).toBeNull();
  });
});

describe("the key of an order attempt", () => {
  const kept = () => sessionStorage.getItem("dishpatch.checkout.attempt") ?? "";

  it("is the same for the same order, also after a reload, and new for a changed one", async () => {
    const first = await idempotencyKeyFor({ lines: [1] });
    expect(await idempotencyKeyFor({ lines: [1] })).toBe(first);
    // A reload loses the page's memory and keeps the tab's storage.
    expect(JSON.parse(kept()).key).toBe(first);
    expect(await idempotencyKeyFor({ lines: [2] })).not.toBe(first);
  });

  it("is kept as a digest, never with the guest's details", async () => {
    await idempotencyKeyFor({
      guest: {
        name: "Asha Rai",
        email: "asha@example.test",
        phone: "+12175550123",
      },
    });
    expect(Object.keys(JSON.parse(kept())).sort()).toEqual([
      "at",
      "digest",
      "key",
    ]);
    expect(kept()).not.toMatch(/Asha|example\.test|5550123/);
  });
});

describe("when an order attempt ends", () => {
  const kept = () => sessionStorage.getItem("dishpatch.checkout.attempt");

  it("stays open when the guest leaves checkout, so a retry finds the same order", async () => {
    const first = await idempotencyKeyFor({ lines: [1] });
    const { unmount } = render(
      <Providers>
        <Checkout dishes={dishes} location={location} />
      </Providers>,
    );
    unmount();
    expect(await idempotencyKeyFor({ lines: [1] })).toBe(first);
  });

  it("is over after a while", async () => {
    const first = await idempotencyKeyFor({ lines: [1] });
    const record = JSON.parse(kept() ?? "{}");
    sessionStorage.setItem(
      "dishpatch.checkout.attempt",
      JSON.stringify({ ...record, at: Date.now() - attemptKeptForMs - 1 }),
    );
    expect(await idempotencyKeyFor({ lines: [1] })).not.toBe(first);
  });

  it("keeps its key when the server refuses the order, so a lost answer cannot make a second order", async () => {
    const { orders } = backend({
      order: () =>
        HttpResponse.json({ code: "ITEM_SOLD_OUT" }, { status: 422 }),
    });
    const user = show();
    await screen.findByTestId("total");
    await fill(user);
    await user.click(pay());
    await waitFor(() => expect(orders).toHaveLength(1));
    await waitFor(() => expect(pay()).toBeEnabled());
    await user.click(pay());
    await waitFor(() => expect(orders).toHaveLength(2));
    expect(orders[0].key).toBeTruthy();
    expect(orders[1].key).toBe(orders[0].key);
    expect(kept()).not.toBeNull();
  });
});

describe("offers by email", () => {
  const box = () =>
    screen.queryByRole("checkbox", { name: "Email me offers from Momo House" });

  it("asks a guest with an empty box, and sends a yes only when they tick it", async () => {
    const { orders } = backend();
    const user = show({
      restaurant: "Momo House",
      location: { ...location, paymentMethods: { cashOnPickup: true } },
    });
    expect(box()).not.toBeChecked();
    await fill(user);
    const place = await screen.findByRole("button", {
      name: /Place pickup order/,
    });
    await waitFor(() => expect(place).toBeEnabled());
    await user.click(place);
    await waitFor(() => expect(orders).toHaveLength(1));
    expect(orders[0].body).not.toHaveProperty("offersByEmail");
  });

  it("sends the yes with the order", async () => {
    const { orders } = backend();
    const user = show({
      restaurant: "Momo House",
      location: { ...location, paymentMethods: { cashOnPickup: true } },
    });
    await fill(user);
    await user.click(box() as HTMLElement);
    const place = await screen.findByRole("button", {
      name: /Place pickup order/,
    });
    await waitFor(() => expect(place).toBeEnabled());
    await user.click(place);
    await waitFor(() => expect(orders).toHaveLength(1));
    expect(orders[0].body).toMatchObject({ offersByEmail: true });
  });

  it.each([
    [true, false],
    [false, true],
    [undefined, true],
  ])("a customer whose choice is %s is asked: %s", async (chosen, asked) => {
    session = {
      status: "signedIn",
      profile: {
        id: "u1",
        name: "Asha Rai",
        email: "asha@example.test",
        phone: "+12175550123",
        roles: ["CUSTOMER"],
      },
    };
    backend();
    let read = false;
    server.use(
      http.get("*/api/v1/me/email-preferences", () => {
        read = true;
        return HttpResponse.json({
          orderUpdates: true,
          marketingEmails: chosen,
        });
      }),
    );
    show({ restaurant: "Momo House" });
    expect(box()).toBeNull();
    await waitFor(() => expect(read).toBe(true));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(box() !== null).toBe(asked);
  });

  it("checks a guest's own code against their email before they order", async () => {
    const { quotes } = backend({
      quote: (body) =>
        (body.guest as { email?: string } | undefined)?.email ===
        "asha@example.test"
          ? HttpResponse.json(
              { code: "COUPON_NOT_FOR_GUEST", status: 422 },
              { status: 422 },
            )
          : HttpResponse.json(
              body.couponCode
                ? { ...quoteBase, discount: "1.25", total: "12.28" }
                : quoteBase,
            ),
    });
    const user = show();
    await screen.findByTestId("total");
    expect(quotes[0]).not.toHaveProperty("guest");
    await user.type(screen.getByLabelText("Promo code"), "K7QX2MPA");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("Discount")).toBeVisible();
    await fill(user);
    expect(
      await screen.findByText(/This code is for a different email address/),
    ).toBeVisible();
    expect(pay()).toBeDisabled();
    expect(screen.queryByText("Discount")).toBeNull();
    // Someone else's code is no dead end.
    await user.click(screen.getByRole("button", { name: "Remove K7QX2MPA" }));
    await waitFor(() => expect(pay()).toBeEnabled());
    expect(quotes.at(-1)).not.toHaveProperty("couponCode");
  });
});

describe("a code beside a discount that comes off by itself", () => {
  const named = {
    ...quoteBase,
    discount: "2.00",
    total: "11.53",
    automaticDiscounts: [{ name: "Opening week", amount: "2.00" }],
  };
  const quoting = (code: (body: { couponCode?: string }) => Response) => {
    const quotes: object[] = [];
    backend({
      quote: (body) => {
        quotes.push(body);
        return (body as { couponCode?: string }).couponCode
          ? code(body as { couponCode?: string })
          : HttpResponse.json(named);
      },
    });
    return quotes;
  };

  it("lets a code go that saves less, and the order can be placed", async () => {
    const quotes = quoting(() =>
      HttpResponse.json({ code: "COUPON_SAVES_LESS" }, { status: 422 }),
    );
    const user = show();
    expect(await screen.findByText("Opening week")).toBeVisible();
    await fill(user);
    await user.type(screen.getByLabelText("Promo code"), "SMALL");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(
      await screen.findByText("This order already has a better discount."),
    ).toBeVisible();
    await waitFor(() => expect(pay()).toBeEnabled());
    expect(screen.getByText("Opening week")).toBeVisible();
    expect(screen.getByTestId("total")).toHaveTextContent("$11.53");
    expect(quotes.at(-1)).not.toHaveProperty("couponCode");
  });

  it("takes a code that saves more in its place", async () => {
    quoting(() =>
      HttpResponse.json({ ...quoteBase, discount: "5.00", total: "8.53" }),
    );
    const user = show();
    expect(await screen.findByText("Opening week")).toBeVisible();
    await user.type(screen.getByLabelText("Promo code"), "BIG");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("Discount")).toBeVisible();
    expect(screen.getByText("applied", { exact: false })).toBeVisible();
    expect(screen.queryByText("Opening week")).toBeNull();
    expect(screen.getByTestId("total")).toHaveTextContent("$8.53");
  });
});

describe("promo code refusals", () => {
  it.each([
    "COUPON_NOT_FOUND",
    "COUPON_NOT_VALID",
    "COUPON_WRONG_LOCATION",
    "COUPON_SIGN_IN_REQUIRED",
    "COUPON_NOT_FOR_CUSTOMER",
    "COUPON_ALREADY_USED",
    "COUPON_CUSTOMER_LIMIT",
    "COUPON_FIRST_ORDER_ONLY",
    "COUPON_MINIMUM_ORDER",
    "COUPON_NO_ELIGIBLE_ITEMS",
  ])("%s has its own words", (code) => {
    expect(couponMessage(code)).toMatch(/code|order/);
  });

  it("is not a code problem for anything else", () => {
    expect(couponMessage("ITEM_SOLD_OUT")).toBeUndefined();
  });
});

// A backend with KAN-338: the location says how to start Stripe, so the
// card is entered on checkout, before the order exists.
describe("checkout with the card form on the page", () => {
  const withCards: Location = {
    ...location,
    cardPayment: {
      publishableKey: "pk_test_location",
      stripeAccount: "acct_location",
    },
  };
  const awaitingCard =
    (total = "13.53") =>
    () =>
      HttpResponse.json(
        {
          id: "order-1",
          orderNumber: "A-7",
          payment: "AWAITING_CARD_PAYMENT",
          totals: { total, currency: "USD" },
        },
        { status: 201 },
      );
  const place = () =>
    screen.getByRole("button", { name: /Place pickup order/ });
  const goodCard = () => {
    elements.submit.mockResolvedValue({});
    stripe.createConfirmationToken.mockResolvedValue({
      confirmationToken: { id: "ctoken_1" },
    });
  };

  it("makes Stripe's fields for the total shown, on the location's own account", async () => {
    backend();
    show({ location: withCards });
    expect(await screen.findByText("Card fields")).toBeVisible();
    expect(loadStripe).toHaveBeenCalledWith("pk_test_location", {
      stripeAccount: "acct_location",
      developerTools: { assistant: { enabled: false } },
    });
    // The quote's total, in cents, and no capture or saving of the card.
    expect(elementsOptions.at(-1)).toEqual({
      mode: "payment",
      amount: 1353,
      currency: "usd",
      allowedPaymentMethodTypes: ["card"],
      appearance: expect.anything(),
    });
    expect(screen.queryByText(/on the next step/)).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Continue to payment/ }),
    ).toBeNull();
  });

  it("offers a card, Apple Pay and Google Pay, and nothing else", async () => {
    backend();
    show({ location: withCards });
    await screen.findByText("Card fields");
    // Whatever the restaurant's Stripe Dashboard has switched on.
    expect(elementsOptions.at(-1)).toMatchObject({
      allowedPaymentMethodTypes: ["card"],
    });
    // Link shows inside a form for cards alone too, unless it is named.
    expect(formOptions.card).toEqual({
      layout: { type: "tabs", defaultCollapsed: false },
      wallets: { applePay: "never", googlePay: "never", link: "never" },
    });
    expect(formOptions.wallets).toEqual({
      buttonHeight: 52,
      buttonTheme: { applePay: "black", googlePay: "black" },
      buttonType: { applePay: "plain", googlePay: "plain" },
      layout: { maxColumns: 2, maxRows: 0, overflow: "never" },
      paymentMethodOrder: ["apple_pay", "google_pay"],
      paymentMethods: {
        // Both of them, also to a guest who has set up neither.
        applePay: "always",
        googlePay: "always",
        amazonPay: "never",
        klarna: "never",
        link: "never",
        paypal: "never",
      },
    });
  });

  describe("saved cards", () => {
    const customer = (): Session => ({
      status: "signedIn",
      profile: {
        id: "u1",
        name: "Asha Rai",
        email: "asha@example.test",
        emailVerified: true,
        phone: "+12175550123",
        roles: ["CUSTOMER"],
      },
    });
    /** Opens a customer's saved cards for as long as `lasts` says. */
    function cards(lasts = [30 * 60_000]) {
      const asked: string[] = [];
      server.use(
        http.post("*/api/v1/locations/loc/saved-cards/session", () => {
          const life = lasts[Math.min(asked.length, lasts.length - 1)] ?? 0;
          asked.push(`secret-${asked.length + 1}`);
          return HttpResponse.json({
            customerSessionClientSecret: asked.at(-1),
            expiresAt: new Date(Date.now() + life).toISOString(),
          });
        }),
      );
      return asked;
    }

    it("lets Stripe's form offer a signed-in customer their cards", async () => {
      backend();
      const asked = cards();
      session = customer();
      show({ location: withCards });
      await screen.findByText("Card fields");
      expect(elementsOptions.at(-1)).toMatchObject({
        customerSessionClientSecret: "secret-1",
        allowedPaymentMethodTypes: ["card"],
      });
      expect(asked).toHaveLength(1);
    });

    it("asks for none as a guest, so nothing can be saved", async () => {
      backend();
      const asked = cards();
      show({ location: withCards });
      await screen.findByText("Card fields");
      expect(elementsOptions.at(-1)).not.toHaveProperty(
        "customerSessionClientSecret",
      );
      expect(asked).toEqual([]);
    });

    it("still takes a card when they cannot be opened", async () => {
      backend();
      server.use(
        http.post("*/api/v1/locations/loc/saved-cards/session", () =>
          HttpResponse.json(
            { status: 403, code: "EMAIL_NOT_VERIFIED" },
            { status: 403 },
          ),
        ),
      );
      session = customer();
      show({ location: withCards });
      await screen.findByText("Card fields");
      expect(elementsOptions.at(-1)).not.toHaveProperty(
        "customerSessionClientSecret",
      );
    });

    it("starts the form again once they have ended, and places no order", async () => {
      const { orders } = backend();
      const asked = cards([-1, 30 * 60_000]);
      goodCard();
      session = customer();
      const placeOrder = () =>
        screen.getByRole("button", { name: /Place pickup order/ });
      const user = show({ location: withCards });
      await screen.findByText("Card fields");
      await screen.findByTestId("total");
      await waitFor(() => expect(placeOrder()).toBeEnabled());
      await user.click(placeOrder());
      // Found anew each time: the page draws it again with the new form.
      await waitFor(() =>
        expect(screen.getByText(/The card form timed out/)).toBeVisible(),
      );
      await waitFor(() =>
        expect(elementsOptions.at(-1)).toMatchObject({
          customerSessionClientSecret: "secret-2",
        }),
      );
      expect(asked).toHaveLength(2);
      expect(orders).toEqual([]);
      await user.click(placeOrder());
      await waitFor(() => expect(orders).toHaveLength(1));
    });
  });

  it("tells Stripe's fields the new amount when the quote changes", async () => {
    backend({
      quote: (body) =>
        HttpResponse.json(
          body.tip ? { ...quoteBase, tip: "2.00", total: "15.53" } : quoteBase,
        ),
    });
    const user = show({ location: withCards });
    await screen.findByText("Card fields");
    await user.click(screen.getByRole("button", { name: "Other" }));
    await user.type(screen.getByLabelText(/Tip amount/), "2");
    await waitFor(() =>
      expect(elementsOptions.at(-1)).toMatchObject({ amount: 1553 }),
    );
  });

  it("makes the token first, then places the order as online and hands the token to the payment", async () => {
    const { orders } = backend({ order: awaitingCard() });
    goodCard();
    const user = show({ location: withCards });
    await screen.findByText("Card fields");
    await fill(user);
    await user.click(place());
    expect(
      await screen.findByText(
        "Card form for order-1, token ctoken_1 for 1353 usd",
      ),
    ).toBeVisible();
    expect(elements.submit).toHaveBeenCalledTimes(1);
    expect(stripe.createConfirmationToken).toHaveBeenCalledWith({
      elements,
      params: { return_url: `${window.location.origin}/checkout` },
    });
    expect(orders).toHaveLength(1);
    expect(orders[0].body).toMatchObject({ paymentMethod: "ONLINE" });
    // The token goes to the payment call only, never with the order.
    expect(JSON.stringify(orders[0].body)).not.toContain("ctoken");
  });

  it("opens a wallet only once the guest's details are in, and places one order", async () => {
    const { orders } = backend({ order: awaitingCard() });
    goodCard();
    const user = show({ location: withCards });
    await screen.findByText("Card fields");
    const early = await pressWallet();
    expect(early.resolve).not.toHaveBeenCalled();
    expect(early.reject).toHaveBeenCalledTimes(1);
    // The guest is taken to what is missing, which is above the button.
    expect(screen.getByLabelText("Full name")).toHaveFocus();
    await fill(user);
    const event = await pressWallet();
    expect(event.resolve).toHaveBeenCalledTimes(1);
    expect(orders).toEqual([]);
    const paymentFailed = vi.fn();
    await act(async () => wallet.onConfirm?.({ paymentFailed }));
    expect(
      await screen.findByText(
        "Card form for order-1, token ctoken_1 for 1353 usd",
      ),
    ).toBeVisible();
    expect(paymentFailed).not.toHaveBeenCalled();
    expect(orders).toHaveLength(1);
    expect(orders[0].body).toMatchObject({ paymentMethod: "ONLINE" });
  });

  it("places one order when the button and a wallet end together", async () => {
    const { orders } = backend({ order: awaitingCard() });
    goodCard();
    const user = show({ location: withCards });
    await screen.findByText("Card fields");
    await fill(user);
    await pressWallet();
    await act(async () => {
      fireEvent.click(place());
      await wallet.onConfirm?.({ paymentFailed: vi.fn() });
    });
    expect(await screen.findByText(/^Card form for order-1/)).toBeVisible();
    expect(stripe.createConfirmationToken).toHaveBeenCalledTimes(1);
    expect(orders).toHaveLength(1);
  });

  it("asks for a second press when a wallet moves the choice to paying online", async () => {
    backend();
    const user = show({ location: withCards });
    await screen.findByText("Card fields");
    await fill(user);
    await user.click(screen.getByRole("radio", { name: /Pay at pickup/ }));
    const first = await pressWallet();
    expect(first.reject).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("radio", { name: "Credit or debit card" }),
    ).toBeChecked();
    expect(screen.getByText(/Press the button again/)).toBeVisible();
    await screen.findByText("Card fields");
    await waitFor(async () =>
      expect((await pressWallet()).resolve).toHaveBeenCalled(),
    );
    expect(screen.queryByText(/Press the button again/)).toBeNull();
  });

  it("holds the token when the order's total is not the one shown", async () => {
    backend({ order: awaitingCard("14.91") });
    goodCard();
    const user = show({ location: withCards });
    await screen.findByText("Card fields");
    await fill(user);
    await user.click(place());
    expect(
      await screen.findByText(
        "Card form for order-1, token ctoken_1 for 1491 usd, waiting",
      ),
    ).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The total changed while you were checking out. It is now $14.91.",
    );
  });

  describe("where a credit card pays a surcharge", () => {
    const withSurcharge = (body: Record<string, unknown>) =>
      HttpResponse.json(
        body.paymentMethod === "ONLINE"
          ? {
              ...quoteBase,
              creditCardSurcharge: {
                amount: "0.41",
                disclosure: "Credit cards pay 3% more.",
              },
            }
          : quoteBase,
      );

    it("names both totals before the guest pays, and only for a card", async () => {
      backend({ quote: withSurcharge });
      const user = show({ location: withCards });
      await screen.findByText("Card fields");
      expect(screen.getByTestId("total")).toHaveTextContent("$13.53");
      expect(
        screen.getByText("Total with a credit card").nextSibling,
      ).toHaveTextContent("$13.94");
      expect(place()).toHaveTextContent("$13.53$13.94 by credit card");
      await user.click(screen.getByRole("radio", { name: /Pay at pickup/ }));
      await waitFor(() =>
        expect(screen.queryByText("Total with a credit card")).toBeNull(),
      );
      expect(place()).not.toHaveTextContent("credit card");
    });

    it("shows a wallet the credit card's amount and what it is made of", async () => {
      backend({ quote: withSurcharge });
      const user = show({ location: withCards });
      await screen.findByText("Card fields");
      expect(elementsOptions.at(-1)).toMatchObject({ amount: 1394 });
      await fill(user);
      const event = await pressWallet();
      expect(event.resolve).toHaveBeenCalledWith({
        lineItems: [
          { name: "Your order", amount: 1353 },
          { name: "Credit card surcharge", amount: 41 },
        ],
      });
    });

    it("says both again beside the placed order, and no amount once the price moved", async () => {
      goodCard();
      backend({ quote: withSurcharge, order: awaitingCard() });
      const user = show({ location: withCards });
      await screen.findByText("Card fields");
      await fill(user);
      await user.click(place());
      expect(await screen.findByText(/Total to pay/)).toHaveTextContent(
        "Total to pay: $13.53, or $13.94 with a credit card",
      );
      expect(screen.getByText(/pay 3% more/)).toHaveTextContent("($0.41)");

      cleanup();
      sessionStorage.clear();
      backend({ quote: withSurcharge, order: awaitingCard("14.91") });
      const next = show({ location: withCards });
      await screen.findByText("Card fields");
      await fill(next);
      await next.click(place());
      expect(await screen.findByText(/Total to pay/)).toHaveTextContent(
        /^Total to pay: \$14\.91$/,
      );
      expect(screen.getByText(/pay 3% more/)).not.toHaveTextContent("$");
    });
  });

  it("places no order when the card cannot be read", async () => {
    const { orders } = backend({ order: awaitingCard() });
    elements.submit.mockResolvedValue({
      error: { message: "Your card number is incomplete." },
    });
    const user = show({ location: withCards });
    await screen.findByText("Card fields");
    await fill(user);
    await user.click(place());
    expect(
      await screen.findByText("Your card number is incomplete."),
    ).toBeVisible();
    expect(stripe.createConfirmationToken).not.toHaveBeenCalled();
    expect(orders).toEqual([]);
  });

  it("shows no card form when there is nothing to pay", async () => {
    const { orders } = backend({
      quote: () => HttpResponse.json({ ...quoteBase, total: "0.00" }),
    });
    const user = show({ location: withCards });
    await screen.findByTestId("total");
    await fill(user);
    expect(screen.queryByText("Card fields")).toBeNull();
    expect(loadStripe).not.toHaveBeenCalled();
    await user.click(place());
    await waitFor(() => expect(orders).toHaveLength(1));
    expect(elements.submit).not.toHaveBeenCalled();
  });

  it("needs no card for cash, and takes none", async () => {
    const { orders } = backend();
    const user = show({ location: withCards });
    await screen.findByText("Card fields");
    await fill(user);
    await user.click(screen.getByRole("radio", { name: "Pay at pickup" }));
    expect(screen.queryByText("Card fields")).toBeNull();
    // The order is priced again for cash before it can be placed.
    await waitFor(() => expect(place()).toBeEnabled());
    await user.click(place());
    await waitFor(() => expect(orders).toHaveLength(1));
    expect(orders[0].body).toMatchObject({ paymentMethod: "CASH_ON_PICKUP" });
    expect(elements.submit).not.toHaveBeenCalled();
  });
});

describe("a location with no way to pay", () => {
  it("shows the one message and no form to fill in", () => {
    backend();
    show({
      location: {
        ...location,
        phone: "+12175550123",
        paymentMethods: { online: false, cashOnPickup: false },
      },
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "This location isn't taking online orders right now. Call (217) 555-0123 to order.",
    );
    expect(screen.getAllByText(/isn't taking online orders/)).toHaveLength(1);
    expect(screen.queryByLabelText("Full name")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("link", { name: "See the menu" })).toBeVisible();
  });

  it("shows the same while online orders are switched off", () => {
    backend();
    show({
      location: {
        ...location,
        paymentMethods: { cashOnPickup: true },
        openNow: false,
        nextOpening: undefined,
      },
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "This location isn't taking online orders right now.",
    );
    expect(screen.queryByLabelText("Full name")).toBeNull();
  });

  it("is unchanged with one way to pay", async () => {
    backend();
    show({ location: { ...location, paymentMethods: { cashOnPickup: true } } });
    expect(await screen.findByLabelText("Full name")).toBeVisible();
    expect(screen.queryByText(/isn't taking online orders/)).toBeNull();
  });
});
