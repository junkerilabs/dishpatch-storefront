import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Location } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import type { Session } from "@/api/session";
import { Providers } from "@/lib/providers";
import type { Dish } from "@/storefront/site/dishes";
import { cartKey } from "./cart-store";
import { Checkout } from "./checkout";
import { attemptKeptForMs, idempotencyKeyFor } from "./order-attempt";
import { couponMessage } from "./order-quote";

let session: Session = { status: "signedOut", ended: false };
vi.mock("@/api/session", () => ({ useSession: () => session }));
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("./card-payment", () => ({
  CardPayment: ({ orderId }: { orderId: string }) => (
    <p>Card form for {orderId}</p>
  ),
}));

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  replace.mockClear();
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
  await user.type(screen.getByLabelText("Name"), "Asha Rai");
  await user.type(screen.getByLabelText("Email"), "asha@example.test");
  await user.type(screen.getByLabelText("Phone"), "+12175550123");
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
      await screen.findByText(/could not price your order just now/),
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
      await screen.findByRole("button", { name: /Place order/ }),
    ).toBeVisible();
  });

  it("has no tip field when the location takes no tips", () => {
    backend();
    show({ location: { ...location, tips: { enabled: false } } });
    expect(screen.queryByLabelText(/Add a tip/)).toBeNull();
  });

  it("sends the tip as typed and prices the order again", async () => {
    const { quotes } = backend();
    const user = show();
    await screen.findByTestId("total");
    await user.type(screen.getByLabelText(/Add a tip/), "2.5");
    await waitFor(() => expect(quotes.at(-1)).toMatchObject({ tip: "2.5" }));
    await user.clear(screen.getByLabelText(/Add a tip/));
    await user.type(screen.getByLabelText(/Add a tip/), "abc");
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
      await screen.findByText("That code is not running right now."),
    ).toBeVisible();
    expect(pay()).toBeDisabled();
    expect(orders).toEqual([]);
  });

  it("fills in a signed-in customer's name and email", async () => {
    backend();
    session = {
      status: "signedIn",
      profile: { id: "c1", name: "Asha Rai", email: "asha@example.test" },
    };
    show();
    await waitFor(() =>
      expect(screen.getByLabelText("Name")).toHaveValue("Asha Rai"),
    );
    expect(screen.getByLabelText("Email")).toHaveValue("asha@example.test");
    expect(screen.getByLabelText("Phone")).toHaveValue("");
  });

  it("lets the browser fill the details in, with the right keyboards", () => {
    backend();
    show();
    expect(screen.getByLabelText("Name")).toHaveAttribute(
      "autocomplete",
      "name",
    );
    expect(screen.getByLabelText("Email")).toHaveAttribute("type", "email");
    expect(screen.getByLabelText("Email")).toHaveAttribute(
      "autocomplete",
      "email",
    );
    expect(screen.getByLabelText("Phone")).toHaveAttribute("type", "tel");
    expect(screen.getByLabelText(/Add a tip/)).toHaveAttribute(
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
    expect(screen.getByRole("link", { name: "terms" })).toHaveAttribute(
      "href",
      "https://example.test/terms",
    );
    expect(screen.getByRole("link", { name: "privacy policy" })).toBeVisible();
  });

  it("says what is missing before anything is sent", async () => {
    const { orders } = backend();
    const user = show();
    await screen.findByTestId("total");
    await user.click(pay());
    expect(await screen.findByText("Enter your name")).toBeVisible();
    expect(screen.getByText("Enter an email address")).toBeVisible();
    expect(screen.getByLabelText("Name")).toHaveAttribute(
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
            errors: [{ field: "guest.phone", message: "Not a phone number" }],
          },
          { status: 400 },
        ),
    });
    const user = show();
    await screen.findByTestId("total");
    await fill(user);
    await user.click(pay());
    expect(await screen.findByText("Not a phone number")).toBeVisible();
    await waitFor(() => expect(screen.getByLabelText("Phone")).toHaveFocus());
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
      /Asha|example\.test|555/,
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
      /Asha|example\.test|555/,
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
    expect(kept()).not.toMatch(/Asha|example\.test|555/);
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
