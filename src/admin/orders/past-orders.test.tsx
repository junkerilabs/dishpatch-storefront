import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { PastOrders } from "./past-orders";

const address = { search: "" };
const go = (href: string) => {
  address.search = href.split("?")[1] ?? "";
};
const push = vi.fn(go);
const replace = vi.fn(go);
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/orders",
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => ({ push, replace }),
}));
const owner = { status: "signedIn", profile: { id: "o", roles: ["OWNER"] } };
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => owner,
}));

const order = (number: string, over: object = {}) => ({
  id: `id-${number}`,
  orderNumber: number,
  guestName: "Asha Karki",
  channel: "WEBSITE",
  status: "PICKED_UP",
  fulfillment: "PICKUP",
  payment: "PAID",
  placedAt: "2026-12-28T18:10:00Z",
  total: "28.10",
  currency: "USD",
  lines: [{ quantity: 2, itemName: "Chicken momo" }],
  ...over,
});
let asked: URLSearchParams[] = [];
let answer: (query: URLSearchParams) => object;
beforeEach(() => {
  address.search = "view=past&location=loc-east";
  push.mockClear();
  replace.mockClear();
  asked = [];
  answer = (query) =>
    query.get("cursor")
      ? { orders: [order("90", { status: "CANCELLED" })] }
      : { orders: [order("98"), order("97")], nextCursor: "next" };
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [
          { id: "loc-east", name: "Eastgate", timeZone: "America/New_York" },
          { id: "loc-maple", name: "Maple", timeZone: "America/New_York" },
        ],
      }),
    ),
    http.get("*/api/v1/orders/status-counts", () =>
      HttpResponse.json({
        total: 9,
        statuses: [
          { status: "CONFIRMED", orders: 2 },
          { status: "READY", orders: 1 },
          { status: "PICKED_UP", orders: 6 },
        ],
      }),
    ),
    http.get("*/api/v1/orders", ({ request }) => {
      const query = new URL(request.url).searchParams;
      asked.push(query);
      return HttpResponse.json(answer(query));
    }),
  );
});
const show = () =>
  render(
    <Providers>
      <PastOrders />
    </Providers>,
  );
const table = () => screen.findByRole("table", { name: "Past orders" });

it("lists finished orders of the chosen location, and more on a press", async () => {
  show();
  const list = await table();
  expect(asked[0].get("locationId")).toBe("loc-east");
  expect(asked[0].getAll("statuses")).toEqual([
    "PICKED_UP",
    "DELIVERED",
    "SERVED",
    "CANCELLED",
  ]);
  const row = within(list).getByRole("row", { name: /#98/ });
  expect(row).toHaveTextContent("Asha Karki");
  expect(row).toHaveTextContent("2 × Chicken momo");
  expect(row).toHaveTextContent("$28.10");
  expect(row).toHaveTextContent("Picked up");

  await userEvent.click(screen.getByRole("button", { name: "Show more" }));
  expect(
    await within(list).findByRole("row", { name: /#90/ }),
  ).toHaveTextContent("Cancelled");
  expect(asked.at(-1)?.get("cursor")).toBe("next");
  expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
});

it("says how many orders are open beside it", async () => {
  show();
  expect(await screen.findByRole("button", { name: "Open 3" })).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Open 3" }));
  expect(push).toHaveBeenCalledWith("/admin/orders?location=loc-east");
});

it("searches after a pause in typing, and keeps it in the address", async () => {
  show();
  await table();
  await userEvent.type(screen.getByLabelText("Search past orders"), "mei");
  await waitFor(() => expect(replace).toHaveBeenCalledOnce());
  expect(new URLSearchParams(address.search).get("q")).toBe("mei");
  expect(new URLSearchParams(address.search).get("view")).toBe("past");
});

it("asks for what the address says, and an order's link carries it along", async () => {
  address.search = "view=past&q=asha&days=all&status=CANCELLED&kind=DELIVERY";
  show();
  const list = await table();
  expect(asked[0].get("search")).toBe("asha");
  expect(asked[0].get("from")).toBeNull();
  expect(asked[0].getAll("statuses")).toEqual(["CANCELLED"]);
  expect(asked[0].get("fulfillment")).toBe("DELIVERY");
  const href = within(list)
    .getByRole("link", { name: "#98" })
    .getAttribute("href");
  expect(href).toMatch(/^\/admin\/orders\/id-98\?/);
  expect(href).toContain("q=asha");
  expect(href).toContain("view=past");
});

it("offers every day when nothing was found in a few", async () => {
  answer = () => ({ orders: [] });
  show();
  expect(await screen.findByText("No past orders found.")).toBeVisible();
  await userEvent.click(
    screen.getByRole("button", { name: "Look at any day" }),
  );
  expect(new URLSearchParams(address.search).get("days")).toBe("all");
});

it("says so when the orders cannot be loaded", async () => {
  server.use(
    http.get("*/api/v1/orders", () =>
      HttpResponse.json({ status: 403, code: "FORBIDDEN" }, { status: 403 }),
    ),
  );
  show();
  expect(
    await screen.findByText("The orders could not be loaded"),
  ).toBeVisible();
});
