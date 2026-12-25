import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, test } from "vitest";
import { server } from "@/api/mock-server";
import { cartKey, readCart } from "@/storefront/ordering/cart-store";
import { Orders } from "./orders";

const plain = {
  tags: [],
  groups: [],
  hasChoices: false,
  minQuantity: 1,
  maxQuantity: 20,
};
const dishes = [
  { ...plain, id: "momo", name: "Chicken momo", soldOut: false },
  { ...plain, id: "thukpa", name: "Thukpa", soldOut: true },
];
const order = (id: string, status: string, lines: object[], more = {}) => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  orderNumber: `10${id}`,
  status,
  placedAt: "2026-12-16T03:30:00Z",
  total: "30.24",
  currency: "USD",
  fulfillment: "PICKUP",
  locationId: "loc",
  lines,
  ...more,
});
const momo = { itemId: "momo", itemName: "Chicken momo", quantity: 2 };
const show = () =>
  render(
    <Orders
      dishes={dishes}
      locations={{ loc: "Maple Avenue" }}
      locationId="loc"
      timeZone="America/Denver"
    />,
  );

beforeEach(() => localStorage.clear());

test("someone who has not ordered is pointed to the menu", async () => {
  server.use(http.get("*/api/v1/orders", () => HttpResponse.json({})));
  show();
  expect(
    await screen.findByText("You have not ordered here yet."),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "See the menu" })).toBeVisible();
});

test("an order in progress links to its tracking page, and has no Order again", async () => {
  server.use(
    http.get("*/api/v1/orders", () =>
      HttpResponse.json({ orders: [order("1", "PREPARING", [momo])] }),
    ),
  );
  show();
  const card = await screen.findByRole("region", {
    name: "Order 101 in progress",
  });
  expect(within(card).getByRole("heading")).toHaveTextContent(
    "Your order is in the kitchen",
  );
  expect(within(card).getByText("2 × Chicken momo")).toBeInTheDocument();
  expect(within(card).getByText("$30.24")).toBeInTheDocument();
  expect(
    within(card).getByRole("link", { name: "Track this order" }),
  ).toHaveAttribute(
    "href",
    "/orders/lookup?order=00000000-0000-4000-8000-000000000001",
  );
  expect(screen.queryByRole("button", { name: /Order again/ })).toBeNull();
});

test("a past order shows its day, dishes, place and total; a cancelled one says so", async () => {
  server.use(
    http.get("*/api/v1/orders", () =>
      HttpResponse.json({
        orders: [
          order("2", "PICKED_UP", [momo]),
          order("3", "CANCELLED", [momo]),
        ],
      }),
    ),
  );
  show();
  const past = await screen.findByRole("region", { name: "Past orders" });
  const [first, second] = within(past).getAllByRole("listitem");
  expect(first).toHaveTextContent("Tuesday, December 15");
  expect(first).toHaveTextContent("2 × Chicken momo");
  expect(first).toHaveTextContent("Pickup · Maple Avenue · #102 · $30.24");
  expect(within(first).getByRole("link", { name: /Receipt/ })).toHaveAttribute(
    "href",
    expect.stringContaining("/orders/lookup?order="),
  );
  expect(second).toHaveTextContent("Cancelled");
});

test("ordering again fills the cart and names what is left out", async () => {
  server.use(
    http.get("*/api/v1/orders", () =>
      HttpResponse.json({
        orders: [
          order("2", "PICKED_UP", [
            momo,
            { itemId: "thukpa", itemName: "Thukpa", quantity: 1 },
            { itemId: "gone", itemName: "Jhol momo", quantity: 1 },
          ]),
        ],
      }),
    ),
  );
  show();
  await userEvent.click(
    await screen.findByRole("button", { name: /Order again/ }),
  );
  const note = screen.getByRole("status");
  expect(note).toHaveTextContent("Added to your order, except:");
  expect(note).toHaveTextContent("Thukpa: sold out today");
  expect(note).toHaveTextContent("Jhol momo: no longer on the menu");
  expect(
    within(note).getByRole("link", { name: "See your order" }),
  ).toHaveAttribute("href", "/cart");
  expect(
    readCart(localStorage.getItem(cartKey("loc"))).lines.map(
      ({ itemId, quantity }) => ({ itemId, quantity }),
    ),
  ).toEqual([{ itemId: "momo", quantity: 2 }]);
});

test("older orders load when asked for", async () => {
  const asked: (string | null)[] = [];
  server.use(
    http.get("*/api/v1/orders", ({ request }) => {
      const cursor = new URL(request.url).searchParams.get("cursor");
      asked.push(cursor);
      return HttpResponse.json(
        cursor
          ? { orders: [order("4", "DELIVERED", [momo])] }
          : { orders: [order("2", "PICKED_UP", [momo])], nextCursor: "next" },
      );
    }),
  );
  show();
  await userEvent.click(
    await screen.findByRole("button", { name: "Show older orders" }),
  );
  expect(await screen.findAllByRole("listitem")).toHaveLength(2);
  expect(
    screen.queryByRole("button", { name: "Show older orders" }),
  ).toBeNull();
  expect(asked).toEqual([null, "next"]);
});

test("a failure to read the orders says so and can be tried again", async () => {
  let fail = true;
  server.use(
    http.get("*/api/v1/orders", () =>
      fail
        ? HttpResponse.json({ status: 500 }, { status: 500 })
        : HttpResponse.json({ orders: [order("2", "PICKED_UP", [momo])] }),
    ),
  );
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    /went wrong on our side/,
  );
  fail = false;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(
    await screen.findByRole("region", { name: "Past orders" }),
  ).toBeInTheDocument();
});
