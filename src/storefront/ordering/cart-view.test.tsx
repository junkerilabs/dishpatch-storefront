import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import type { Session } from "@/api/session";
import type { Dish } from "@/storefront/site/dishes";
import { cartProblem } from "./cart-problems";
import { type CartLine, cartKeptForMs, cartKey } from "./cart-store";
import { CartView } from "./cart-view";
import { planKey } from "./order-plan";

let session: Session = { status: "loading" };
vi.mock("@/api/session", () => ({ useSession: () => session }));
// The cart's page holds the order details pop-up, which reads the address.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/cart",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.useRealTimers();
  session = { status: "loading" };
});

const dish = (id: string, name: string, rest: Partial<Dish> = {}): Dish => ({
  id,
  name,
  price: "$1.00",
  soldOut: false,
  hasChoices: false,
  tags: [],
  groups: [],
  minQuantity: 1,
  maxQuantity: 99,
  ...rest,
});
const dishes = [
  dish("momo", "Chicken momo"),
  dish("thali", "Thali plate", {
    groups: [
      {
        id: "g",
        name: "Curry",
        min: 1,
        max: 1,
        choices: [{ id: "paneer", name: "Paneer", soldOut: false }],
      },
    ],
  }),
  dish("soup", "Thukpa", { soldOut: true }),
];
const line = (key: string, itemId: string, rest: Partial<CartLine> = {}) => ({
  key,
  itemId,
  choiceIds: [],
  quantity: 1,
  ...rest,
});
const saved = (lines: CartLine[], savedAt = Date.now()) =>
  localStorage.setItem(
    cartKey("loc"),
    JSON.stringify({ v: 1, savedAt, lines }),
  );

/** Answers each check with figures no sum in the page could produce. */
function priceWith(
  answer?: (body: {
    lines: { itemId: string; quantity: number }[];
  }) => Response,
) {
  const asked: { lines: { itemId: string; quantity: number }[] }[] = [];
  server.use(
    http.post("*/api/v1/locations/loc/cart-check", async ({ request }) => {
      const body = (await request.json()) as (typeof asked)[number];
      asked.push(body);
      if (answer) return answer(body);
      return HttpResponse.json({
        lines: body.lines.map(({ itemId, quantity }) => ({
          itemId,
          quantity,
          lineTotal: { amount: `${quantity}3.17`, currency: "USD" },
        })),
        subtotal: { amount: `9${body.lines.length}1.07`, currency: "USD" },
      });
    }),
  );
  return asked;
}
const show = () =>
  render(<CartView dishes={dishes} locationId="loc" currency="USD" />);

describe("your order, with the location's details", () => {
  const location = {
    id: "loc",
    name: "Downtown",
    currency: "USD",
    pickupPreparationMinutes: 20,
    acceptsDelivery: true,
    paymentMethods: { cashOnPickup: true, cashOnDelivery: true },
  };
  const full = () =>
    render(
      <CartView
        dishes={dishes}
        locationId="loc"
        currency="USD"
        location={location}
      />,
    );
  const quoted = {
    currency: "USD",
    subtotal: "911.07",
    discount: "0.00",
    tax: "7.13",
    total: "918.20",
  };
  function quoteWith(answer?: (body: Record<string, unknown>) => Response) {
    const asked: Record<string, unknown>[] = [];
    server.use(
      http.post("*/api/v1/locations/loc/order-quotes", async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        asked.push(body);
        return answer ? answer(body) : HttpResponse.json(quoted);
      }),
    );
    return asked;
  }

  it("shows how the order is planned and the server's full price", async () => {
    priceWith();
    const asked = quoteWith();
    saved([line("a", "momo")]);
    full();
    expect(screen.getByText("Pickup · Downtown")).toBeVisible();
    expect(
      screen.getByText("As soon as possible · Ready in about 20 minutes"),
    ).toBeVisible();
    expect(await screen.findByTestId("total")).toHaveTextContent("$918.20");
    expect(screen.getByText("Tax")).toBeVisible();
    expect(screen.getByText("$7.13")).toBeVisible();
    expect(
      screen.getByRole("link", { name: /Go to checkout/ }),
    ).toHaveTextContent("$918.20");
    expect(asked[0]).toMatchObject({
      fulfillment: "PICKUP",
      paymentMethod: "CASH_ON_PICKUP",
    });
  });

  it("applies a promo code and keeps it for checkout", async () => {
    priceWith();
    const asked = quoteWith((body) =>
      body.couponCode === "OLD"
        ? HttpResponse.json({ code: "COUPON_NOT_VALID" }, { status: 422 })
        : HttpResponse.json(
            body.couponCode
              ? { ...quoted, discount: "9.11", total: "909.09" }
              : quoted,
          ),
    );
    saved([line("a", "momo")]);
    full();
    const user = userEvent.setup();
    await screen.findByTestId("total");
    await user.type(screen.getByRole("textbox", { name: "Promo code" }), "OLD");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(
      await screen.findByText("That code isn't active right now."),
    ).toBeVisible();
    await user.clear(screen.getByRole("textbox", { name: "Promo code" }));
    await user.type(
      screen.getByRole("textbox", { name: "Promo code" }),
      "MOMO10",
    );
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(screen.getByTestId("total")).toHaveTextContent("$909.09"),
    );
    expect(screen.getByText("Discount")).toBeVisible();
    expect(asked.at(-1)).toMatchObject({ couponCode: "MOMO10" });
    expect(JSON.parse(sessionStorage.getItem(planKey("loc")) ?? "{}")).toEqual({
      fulfillment: "PICKUP",
      couponCode: "MOMO10",
    });
    await user.click(
      screen.getByRole("button", { name: "Remove the promo code" }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("total")).toHaveTextContent("$918.20"),
    );
  });

  it("keeps the price on show when a code is refused and a discount comes off by itself", async () => {
    priceWith();
    const named = {
      ...quoted,
      discount: "9.11",
      total: "909.09",
      automaticDiscounts: [{ name: "Opening week", amount: "9.11" }],
    };
    const asked = quoteWith((body) =>
      body.couponCode
        ? HttpResponse.json({ code: "COUPON_SAVES_LESS" }, { status: 422 })
        : HttpResponse.json(named),
    );
    saved([line("a", "momo")]);
    full();
    const user = userEvent.setup();
    expect(await screen.findByText("Opening week")).toBeVisible();
    await user.type(
      screen.getByRole("textbox", { name: "Promo code" }),
      "MOMO10",
    );
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(
      await screen.findByText("This order already has a better discount."),
    ).toBeVisible();
    await waitFor(() =>
      expect(screen.getByTestId("total")).toHaveTextContent("$909.09"),
    );
    expect(screen.getByText("Opening week")).toBeVisible();
    // The code is let go, so checkout opens with the better discount.
    await waitFor(() => expect(asked.at(-1)).not.toHaveProperty("couponCode"));
    expect(sessionStorage.getItem(planKey("loc"))).not.toContain("MOMO10");
    expect(
      screen.getByText("This order already has a better discount."),
    ).toBeVisible();
  });

  it("shows only the subtotal for a delivery, whose address is checked at checkout", async () => {
    priceWith();
    const asked = quoteWith();
    sessionStorage.setItem(
      planKey("loc"),
      JSON.stringify({ fulfillment: "DELIVERY" }),
    );
    saved([line("a", "momo")]);
    full();
    expect(await screen.findByText("Delivery · Downtown")).toBeVisible();
    expect(
      await screen.findByText("Tax and fees are added at checkout."),
    ).toBeVisible();
    expect(screen.queryByTestId("total")).toBeNull();
    expect(asked).toEqual([]);
  });

  it("falls back to the subtotal when the full price cannot be worked out", async () => {
    priceWith();
    quoteWith(() => HttpResponse.json({}, { status: 500 }));
    saved([line("a", "momo")]);
    full();
    expect(
      await screen.findByText("Tax and fees are added at checkout."),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Go to checkout" })).toBeVisible();
  });

  const page = (rest: Partial<Parameters<typeof CartView>[0]> = {}) =>
    render(
      <CartView
        dishes={dishes}
        locationId="loc"
        currency="USD"
        location={location}
        restaurant="Namche Kitchen"
        manyLocations
        {...rest}
      />,
    );

  it("on its own page, says what the order is and puts the price in a summary", async () => {
    priceWith();
    quoteWith();
    saved([line("a", "momo", { quantity: 2 }), line("b", "thali")]);
    page();
    expect(
      screen.getByText("3 items · pickup from Namche Kitchen · Downtown"),
    ).toBeVisible();
    const plan = screen.getByRole("region", { name: "Pickup details" });
    expect(within(plan).getByText("Pickup · Downtown")).toBeVisible();
    expect(within(plan).getByRole("link", { name: /^Change/ })).toHaveAttribute(
      "href",
      "/cart?order=pickup",
    );
    const items = screen.getByRole("region", { name: "Items in your order" });
    expect(within(items).getAllByRole("listitem")).toHaveLength(2);
    expect(
      within(items).getByRole("link", { name: "+ Add more items" }),
    ).toHaveAttribute("href", "/menu");
    const summary = screen.getByRole("complementary", {
      name: "Order summary",
    });
    expect(
      within(summary).getByRole("heading", { level: 2, name: "Summary" }),
    ).toBeVisible();
    expect(await within(summary).findByTestId("total")).toHaveTextContent(
      "$918.20",
    );
    expect(
      within(summary).getByRole("textbox", { name: "Promo code" }),
    ).toBeVisible();
    expect(
      within(summary).getByRole("link", { name: /Go to checkout/ }),
    ).toHaveTextContent("$918.20");
    // Nothing is said about a tip where the location takes none.
    expect(screen.queryByText(/tip/i)).toBeNull();
  });

  it("names a delivery, and one item", async () => {
    priceWith();
    quoteWith();
    sessionStorage.setItem(
      planKey("loc"),
      JSON.stringify({ fulfillment: "DELIVERY" }),
    );
    saved([line("a", "momo")]);
    page({ manyLocations: false });
    expect(
      await screen.findByText("1 item · delivery from Namche Kitchen"),
    ).toBeVisible();
    expect(
      screen
        .getByRole("region", { name: "Delivery details" })
        .querySelector("a[href='/cart?order=delivery']"),
    ).not.toBeNull();
  });

  it("says a tip comes at checkout only where the location takes tips", async () => {
    priceWith();
    quoteWith();
    saved([line("a", "momo")]);
    page({ location: { ...location, tips: { enabled: true } } });
    await screen.findByTestId("total");
    expect(screen.getByText("You can add a tip at checkout.")).toBeVisible();
  });

  it("shows the points the server counts: earned when signed in, offered when not", async () => {
    priceWith();
    quoteWith(() => HttpResponse.json({ ...quoted, pointsToEarn: 1250 }));
    saved([line("a", "momo")]);
    session = { status: "signedIn", profile: { roles: ["CUSTOMER"] } };
    const { unmount } = page();
    const summary = () =>
      screen.getByRole("complementary", { name: "Order summary" });
    await within(summary()).findByTestId("total");
    expect(summary()).toHaveTextContent(
      "You will earn 1,250 points on this order.",
    );
    unmount();

    session = { status: "signedOut" };
    page();
    await within(summary()).findByTestId("total");
    expect(summary()).toHaveTextContent(
      "Sign in to earn 1,250 points on this order.",
    );
    expect(
      within(summary()).getByRole("link", { name: "Sign in" }),
    ).toHaveAttribute("href", "/sign-in?next=%2Fcart");
  });

  it("promises no points to someone who works here, and does not ask them to sign in", async () => {
    priceWith();
    quoteWith(() => HttpResponse.json({ ...quoted, pointsToEarn: 1250 }));
    saved([line("a", "momo")]);
    session = { status: "signedIn", profile: { roles: ["OWNER"] } };
    page();
    await screen.findByTestId("total");
    expect(screen.queryByText(/points/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });

  it("says nothing about points the server does not count", async () => {
    priceWith();
    quoteWith();
    saved([line("a", "momo")]);
    session = { status: "signedIn", profile: { roles: ["CUSTOMER"] } };
    page();
    await screen.findByTestId("total");
    expect(screen.queryByText(/points/)).toBeNull();
  });

  it("offers the owner's picks that are not in the order, under the owner's heading", async () => {
    priceWith();
    quoteWith();
    saved([line("a", "momo")]);
    page({
      picks: {
        heading: "House favourites",
        dishes: [
          dishes[0],
          dishes[2],
          { ...dishes[1], hasChoices: true },
          dish("dal", "Dal bhat", { price: "$9.00" }),
          dish("chiya", "Chiya"),
        ],
      },
    });
    const picks = screen.getByRole("region", { name: "House favourites" });
    // Not the momo in the order, not the sold-out soup, and no more than two.
    expect(
      within(picks)
        .getAllByRole("listitem")
        .map((one) => one.textContent),
    ).toEqual(["Thali plate$1.00+", "Dal bhat$9.00+"]);
    expect(
      within(picks).getByRole("link", { name: "Thali plate: choose options" }),
    ).toHaveAttribute("href", "/cart?item=thali");
    expect(
      within(picks).getByRole("link", {
        name: "Dal bhat: add to your order",
      }),
    ).toHaveAttribute("href", "/cart?item=dal");
  });

  it("shows no picks when every one is in the order", async () => {
    priceWith();
    quoteWith();
    saved([line("a", "momo")]);
    page({ picks: { heading: "House favourites", dishes: [dishes[0]] } });
    await screen.findByTestId("total");
    expect(screen.queryByText("House favourites")).toBeNull();
  });
});

describe("your order", () => {
  it("says so when it is empty, with a way to the menu", () => {
    show();
    expect(screen.getByText(/Your order is empty/)).toBeVisible();
    expect(screen.getByRole("link", { name: "See the menu" })).toHaveAttribute(
      "href",
      "/menu",
    );
  });

  it("shows names and choices from the live menu and prices from the server", async () => {
    const asked = priceWith();
    saved([
      line("a", "momo", { quantity: 2 }),
      line("b", "thali", { choiceIds: ["paneer"], note: "Mild" }),
    ]);
    show();
    const [momo, thali] = screen.getAllByRole("listitem");
    expect(momo).toHaveTextContent("Chicken momo");
    expect(thali).toHaveTextContent("Paneer · Note: Mild");
    expect(await within(momo).findByText("$23.17")).toBeVisible();
    expect(within(thali).getByText("$13.17")).toBeVisible();
    expect(screen.getByText("$921.07")).toBeVisible();
    expect(asked).toEqual([
      {
        fulfillment: "PICKUP",
        lines: [
          { itemId: "momo", choiceIds: [], quantity: 2 },
          {
            itemId: "thali",
            choiceIds: ["paneer"],
            quantity: 1,
            specialInstructions: "Mild",
          },
        ],
      },
    ]);
    expect(
      within(thali).getByRole("link", { name: "Edit Thali plate" }),
    ).toHaveAttribute("href", "/cart?item=thali&line=b");
  });

  it("beside the menu, opens a dish to change on the menu", async () => {
    priceWith();
    saved([line("b", "thali", { choiceIds: ["paneer"] })]);
    render(
      <CartView dishes={dishes} locationId="loc" currency="USD" compact />,
    );
    expect(
      screen.getByRole("link", { name: "Edit Thali plate" }),
    ).toHaveAttribute("href", "/menu?item=thali&line=b");
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.queryByRole("link", { name: /Add more items/ })).toBeNull();
  });

  it("changes a quantity, removes a line, and asks the server again", async () => {
    const asked = priceWith();
    const user = userEvent.setup();
    saved([line("a", "momo"), line("b", "thali", { choiceIds: ["paneer"] })]);
    show();
    await screen.findByText("$921.07");
    await user.click(
      within(
        screen.getByRole("group", { name: "Quantity of Chicken momo" }),
      ).getByRole("button", { name: "One more" }),
    );
    expect(await screen.findByText("$23.17")).toBeVisible();
    await user.click(
      screen.getByRole("button", { name: "Remove Thali plate" }),
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    await waitFor(() => expect(asked.at(-1)?.lines).toHaveLength(1));
    expect(await screen.findByText("$911.07")).toBeVisible();
  });

  it("sends one request for quick changes", async () => {
    const asked = priceWith();
    const user = userEvent.setup();
    saved([line("a", "momo")]);
    show();
    await screen.findByText("$13.17");
    const more = screen.getByRole("button", { name: "One more" });
    await user.click(more);
    await user.click(more);
    await user.click(more);
    expect(await screen.findByText("$43.17")).toBeVisible();
    expect(asked.map((body) => body.lines[0].quantity)).toEqual([1, 4]);
  });

  it("never lets an older answer replace a newer one", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const waiting: (() => void)[] = [];
    priceWith(
      (body) =>
        new Promise<Response>((resolve) =>
          waiting.push(() =>
            resolve(
              HttpResponse.json({
                lines: [
                  {
                    itemId: "momo",
                    lineTotal: {
                      amount: `${body.lines[0].quantity}0.00`,
                      currency: "USD",
                    },
                  },
                ],
                subtotal: { amount: "1.00", currency: "USD" },
              }),
            ),
          ),
        ) as unknown as Response,
    );
    saved([line("a", "momo")]);
    show();
    await act(() => vi.advanceTimersByTimeAsync(500));
    await waitFor(() => expect(waiting).toHaveLength(1));
    act(() => screen.getByRole("button", { name: "One more" }).click());
    await act(() => vi.advanceTimersByTimeAsync(500));
    await waitFor(() => expect(waiting).toHaveLength(2));
    // The newer answer arrives first, then the older one.
    await act(async () => waiting[1]());
    expect(await screen.findByText("$20.00")).toBeVisible();
    await act(async () => waiting[0]());
    await act(() => vi.advanceTimersByTimeAsync(50));
    expect(screen.getByText("$20.00")).toBeVisible();
    expect(screen.queryByText("$10.00")).toBeNull();
  });

  it("says which dishes are gone or sold out, prices the rest, and removes them in one go", async () => {
    const asked = priceWith();
    const user = userEvent.setup();
    saved([line("a", "momo"), line("b", "soup"), line("c", "archived")]);
    show();
    expect(
      screen.getByText("2 dishes in your order are no longer available."),
    ).toBeVisible();
    expect(screen.getByText(/Sold out\. Remove it/)).toBeVisible();
    expect(screen.getAllByText("Unavailable dish")[0]).toBeVisible();
    await screen.findByText("$13.17");
    expect(asked[0].lines.map((one) => one.itemId)).toEqual(["momo"]);
    await user.click(screen.getByRole("button", { name: "Remove them" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("says when the order was started a while ago", () => {
    priceWith();
    saved([line("a", "momo")], Date.now() - cartKeptForMs - 1000);
    show();
    expect(screen.getByText(/started this order a while ago/)).toBeVisible();
  });

  it("gives a refusal its own message and fix", async () => {
    priceWith(() =>
      HttpResponse.json(
        { code: "ITEM_SOLD_OUT", itemId: "momo", title: "Sold out" },
        { status: 409 },
      ),
    );
    const user = userEvent.setup();
    saved([line("a", "momo"), line("b", "thali", { choiceIds: ["paneer"] })]);
    show();
    expect(await screen.findByText("Chicken momo is sold out.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Remove it" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("keeps the order and says so when the server cannot be reached", async () => {
    priceWith(() => HttpResponse.json({}, { status: 500 }));
    saved([line("a", "momo")]);
    show();
    expect(
      await screen.findByText(/Your total couldn't be loaded/),
    ).toBeVisible();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
});

describe("what no longer fits", () => {
  const lines = [
    line("a", "momo"),
    line("b", "thali", { choiceIds: ["paneer"] }),
  ];
  const byId = new Map(dishes.map((one) => [one.id, one]));
  const read = (code: string, extra = {}) =>
    cartProblem({ code, extra }, lines, byId, (amount) => `$${amount}`);

  it("names the dish and offers to remove it", () => {
    expect(read("ITEM_SOLD_OUT", { itemId: "momo" })).toEqual({
      message: "Chicken momo is sold out.",
      removeKeys: ["a"],
    });
    expect(read("ITEM_NOT_ON_MENU", { itemId: "momo" }).message).toBe(
      "Chicken momo is no longer on the menu.",
    );
  });

  it("offers to choose again when options changed", () => {
    expect(
      read("CHOICE_SOLD_OUT", { itemId: "thali", choiceId: "paneer" }),
    ).toEqual({
      message: "The options for Thali plate have changed. Please choose again.",
      editKeys: ["b"],
      removeKeys: ["b"],
    });
  });

  it("gives closed, under the minimum and out of zone their own words", () => {
    expect(read("LOCATION_CLOSED").message).toMatch(
      /isn't taking orders right now/,
    );
    expect(read("BELOW_MINIMUM_ORDER", { minOrderAmount: "15.00" })).toEqual({
      message: "The minimum order is $15.00. Add more items to continue.",
      toMenu: true,
    });
    expect(read("OUTSIDE_DELIVERY_ZONES").message).toMatch(
      /outside the delivery area/,
    );
  });

  it("has a plain message for a code it does not know", () => {
    for (const code of ["A_CODE_ADDED_LATER", "ACCESS_DENIED"]) {
      expect(read(code).message).toMatch(/ call the restaurant\.$/);
      expect(read(code).notTheOrder).toBe(true);
    }
  });
});

describe("a location with no way to pay", () => {
  const message =
    "This location isn't taking online orders right now. Call (217) 555-0123 to order.";
  const closed = {
    id: "loc",
    name: "Downtown",
    currency: "USD",
    phone: "+12175550123",
    paymentMethods: { online: false, cashOnPickup: false },
  };
  const quotes = () =>
    server.use(
      http.post("*/api/v1/locations/loc/order-quotes", () =>
        HttpResponse.json({
          currency: "USD",
          subtotal: "911.07",
          tax: "7.13",
          total: "918.20",
        }),
      ),
    );
  const showAt = (location: object) =>
    render(
      <CartView
        dishes={dishes}
        locationId="loc"
        currency="USD"
        location={location}
      />,
    );

  it("says so once, and checkout stays closed", async () => {
    saved([line("a", "momo")]);
    priceWith();
    quotes();
    showAt(closed);
    expect(await screen.findByRole("status")).toHaveTextContent(message);
    expect(screen.getAllByText(/isn't taking online orders/)).toHaveLength(1);
    const checkout = screen.getByRole("link", { name: /Go to checkout/ });
    await waitFor(() =>
      expect(checkout).toHaveAttribute("aria-disabled", "true"),
    );
    expect(
      screen.getByRole("link", { name: "(217) 555-0123" }),
    ).toHaveAttribute("href", "tel:+12175550123");
  });

  it("says the same when online orders are switched off", async () => {
    saved([line("a", "momo")]);
    const refused = () =>
      HttpResponse.json(
        { code: "LOCATION_CLOSED", status: 409, title: "Closed" },
        {
          status: 409,
          headers: { "Content-Type": "application/problem+json" },
        },
      );
    const asked = priceWith(refused);
    server.use(http.post("*/api/v1/locations/loc/order-quotes", refused));
    // The backend then calls it closed, and names no next opening.
    showAt({
      ...closed,
      paymentMethods: { cashOnPickup: true },
      openNow: false,
    });
    expect(
      await screen.findByText(/isn't taking online orders right now/),
    ).toHaveTextContent(message);
    await waitFor(() =>
      expect(
        screen.getByRole("link", { name: /Go to checkout/ }),
      ).toHaveAttribute("aria-disabled", "true"),
    );
    // The refusal arrived, and adds no second message.
    await waitFor(() => expect(asked).not.toHaveLength(0));
    await waitFor(() =>
      expect(document.querySelector("[aria-busy=true]")).toBeNull(),
    );
    expect(screen.queryByText(/closed right now/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says nothing when there is one way to pay", async () => {
    saved([line("a", "momo")]);
    priceWith();
    quotes();
    showAt({ ...closed, paymentMethods: { cashOnPickup: true } });
    await screen.findByRole("link", { name: /Go to checkout/ });
    expect(screen.queryByText(/isn't taking online orders/)).toBeNull();
  });
});
