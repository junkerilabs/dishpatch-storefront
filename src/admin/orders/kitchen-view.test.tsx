import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderSummaryResponse } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { KitchenView } from "./kitchen-view";

const address = { search: "" };
const push = vi.fn((href: string) => {
  address.search = href.split("?")[1] ?? "";
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/orders/kitchen",
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => ({ push, replace: vi.fn() }),
}));

// The stream itself is tested beside its code.
vi.mock("@/api/follow-orders", () => ({ followOrders: vi.fn() }));

const staff = {
  status: "signedIn",
  profile: { id: "s", roles: ["STAFF"], managedLocationIds: ["loc-maple"] },
};
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => staff,
}));

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();
const order = (over: Partial<OrderSummaryResponse>): OrderSummaryResponse => ({
  id: "o-1",
  orderNumber: "1041",
  guestName: "Dev P.",
  status: "CONFIRMED",
  fulfillment: "PICKUP",
  payment: "PAID",
  placedAt: minutesAgo(9),
  total: "14.04",
  currency: "USD",
  lines: [
    {
      lineId: "l1",
      quantity: 2,
      itemName: "Example dish",
      modifiers: [{ choiceName: "Steamed" }],
    },
  ],
  ...over,
});

let list: OrderSummaryResponse[] = [];
let asked: URL[] = [];
let sent: string[] = [];
beforeEach(() => {
  address.search = "";
  push.mockClear();
  asked = [];
  sent = [];
  list = [
    order({
      id: "ready",
      orderNumber: "1040",
      guestName: "Noor A.",
      status: "READY_FOR_PICKUP",
      payment: "CASH_DUE",
      placedAt: minutesAgo(17),
    }),
    order({
      id: "new",
      orderNumber: "1046",
      guestName: "Priya S.",
      specialInstructions: "No onions, please",
      placedAt: minutesAgo(1),
      lines: [
        {
          lineId: "l1",
          quantity: 1,
          itemName: "Example curry",
          specialInstructions: "Peanut allergy",
        },
      ],
    }),
    order({
      id: "unpaid",
      orderNumber: "1047",
      guestName: "Sam K.",
      status: "PENDING",
      payment: "AWAITING_CARD_PAYMENT",
      placedAt: minutesAgo(0),
    }),
  ];
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [
          { id: "loc-east", name: "Eastgate" },
          { id: "loc-maple", name: "Maple Avenue" },
        ],
      }),
    ),
    http.get("*/api/v1/locations/:id/printers", () =>
      HttpResponse.json({ content: [] }),
    ),
    http.get("*/api/v1/locations/:id/printer-settings", () =>
      HttpResponse.json({ autoPrint: "OFF" }),
    ),
    http.get("*/api/v1/orders", ({ request }) => {
      asked.push(new URL(request.url));
      return HttpResponse.json({ orders: list });
    }),
    http.get("*/api/v1/orders/:id", ({ params }) =>
      HttpResponse.json(
        list.find((one) => one.id === params.id),
        { headers: { ETag: '"4"' } },
      ),
    ),
    http.patch("*/api/v1/orders/:id/status", async ({ request, params }) => {
      const { status } = (await request.json()) as { status: string };
      sent.push(`${params.id}:${status}`);
      list = list.map((one) =>
        one.id === params.id ? ({ ...one, status } as typeof one) : one,
      );
      return HttpResponse.json({}, { headers: { ETag: '"5"' } });
    }),
  );
});

const show = () =>
  render(
    <Providers>
      <KitchenView />
    </Providers>,
  );
const rows = async () =>
  within(await screen.findByRole("list", { name: "Open orders" }))
    .getAllByRole("listitem")
    .filter((item) => item.hasAttribute("data-order"));
const rowOf = async (number: string) => {
  const row = (await rows()).find((item) =>
    item.textContent?.includes(`#${number}`),
  );
  if (!row) throw new Error(`no row for ${number}`);
  return row;
};

describe("the kitchen's tablet", () => {
  it("is the same list in the same order: new first, then the longest wait", async () => {
    show();
    expect(
      (await rows()).map((row) => /#(\d+)/.exec(row.textContent ?? "")?.[1]),
    ).toEqual(["1046", "1047", "1040"]);
    expect(asked[0].searchParams.getAll("statuses")).toEqual([
      "PENDING",
      "CONFIRMED",
      "PREPARING",
      "READY_FOR_PICKUP",
      "READY",
      "OUT_FOR_DELIVERY",
    ]);
    // Staff with one location see that location's orders.
    expect(asked[0].searchParams.get("locationId")).toBe("loc-maple");
    expect(screen.getByText("3 open orders")).toBeVisible();
    expect(screen.getByText("Maple Avenue")).toBeVisible();
  });

  it("has one row per order, never cards in columns", async () => {
    show();
    const list = await screen.findByRole("list", { name: "Open orders" });
    expect(list.tagName).toBe("UL");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("makes notes stand out, and an allergy most of all", async () => {
    show();
    const row = await rowOf("1046");
    const notes = [...row.querySelectorAll("[data-note]")];
    expect(notes.map((note) => note.getAttribute("data-note"))).toEqual([
      "allergy",
      "note",
    ]);
    expect(notes[0]).toHaveTextContent("Allergy: Peanut allergy");
    expect(notes[1]).toHaveTextContent("Note: No onions, please");
  });

  it("says what is owed at the counter, and why an unpaid order has no button", async () => {
    show();
    expect(await rowOf("1040")).toHaveTextContent("Pay at pickup $14.04");
    const unpaid = await rowOf("1047");
    expect(within(unpaid).queryByRole("button")).toBeNull();
    expect(unpaid).toHaveTextContent("Waiting for the card payment");
  });

  it("moves an order on with one press where a slip does no harm", async () => {
    const user = userEvent.setup();
    show();
    await user.click(
      within(await rowOf("1046")).getByRole("button", {
        name: /Start preparing/,
      }),
    );
    await waitFor(() => expect(sent).toEqual(["new:PREPARING"]));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks before the last step, because an order never moves back", async () => {
    const user = userEvent.setup();
    show();
    await user.click(
      within(await rowOf("1040")).getByRole("button", { name: /Picked up/ }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Picked up: order #1040?");
    expect(dialog).toHaveTextContent("An order cannot be moved back");
    // "Not yet" changes nothing.
    await user.click(within(dialog).getByRole("button", { name: "Not yet" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent).toEqual([]);

    await user.click(
      within(await rowOf("1040")).getByRole("button", { name: /Picked up/ }),
    );
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Yes, picked up",
      }),
    );
    await waitFor(() => expect(sent).toEqual(["ready:PICKED_UP"]));
  });

  it("says so while the connection is down", async () => {
    server.use(http.get("*/api/v1/orders", () => HttpResponse.error()));
    show();
    expect(await screen.findByText(/Connection lost\./)).toBeVisible();
  });

  it("leads back to the orders screen, keeping the location", async () => {
    staff.profile = { id: "o", roles: ["OWNER"] } as never;
    address.search = "location=loc-east";
    show();
    await rows();
    expect(
      screen.getByRole("link", { name: "Leave kitchen view" }),
    ).toHaveAttribute("href", "/admin/orders?location=loc-east");
    // Someone with several locations picks one here, with no sidebar.
    const picker = screen.getByRole("combobox", { name: "Location" });
    expect(picker).toHaveValue("loc-east");
    await userEvent.setup().selectOptions(picker, "Maple Avenue");
    expect(push).toHaveBeenCalledWith(
      "/admin/orders/kitchen?location=loc-maple",
    );
    staff.profile = {
      id: "s",
      roles: ["STAFF"],
      managedLocationIds: ["loc-maple"],
    };
  });
});

describe("who ordered, on the kitchen's tablet", () => {
  it("names a signed-in customer as it names a guest", async () => {
    list = [
      { ...list[0], guestName: undefined, customerName: "Maya Tamang" },
      { ...list[1], customerName: list[1].guestName },
    ];
    show();
    const text = (await rows()).map((row) => row.textContent ?? "");
    expect(text.some((row) => row.includes("Maya Tamang"))).toBe(true);
    expect(text.some((row) => row.includes(String(list[1].guestName)))).toBe(
      true,
    );
  });

  it("calls a till order without a name a guest's", async () => {
    list = [{ ...list[0], guestName: undefined, channel: "TILL" }];
    show();
    const [row] = await rows();
    expect(row).toHaveTextContent("Guest");
    expect(screen.queryByText("Account deleted")).toBeNull();
  });
});

describe("orders asked for a set time, on the kitchen's tablet", () => {
  const hoursAhead = (hours: number) =>
    new Date(Date.now() + hours * 3600_000).toISOString();

  it("puts an order for later under its own heading, with its day and time", async () => {
    list = [
      order({
        id: "later",
        orderNumber: "1050",
        requestedTime: hoursAhead(26),
        kitchenAt: hoursAhead(25.5),
      }),
      ...list,
    ];
    show();
    const numbers = (await rows()).map(
      (row) => /#(\d+)/.exec(row.textContent ?? "")?.[1],
    );
    expect(numbers.at(-1)).toBe("1050");
    // The heading stands just before the later order's row.
    const row = await rowOf("1050");
    expect(row.previousElementSibling).toHaveTextContent(
      "For later · not to start yet",
    );
    expect(await rowOf("1050")).toHaveTextContent(/For .+ at \d+:\d\d [AP]M/);
  });

  it("goes by when the kitchen should start, not by the asked-for time", async () => {
    list = [
      order({
        id: "due",
        orderNumber: "1051",
        requestedTime: hoursAhead(0.25),
        kitchenAt: minutesAgo(5),
      }),
    ];
    show();
    expect(await rowOf("1051")).toHaveTextContent(/For (today|tomorrow) at/);
    expect(screen.queryByText("For later · not to start yet")).toBeNull();
  });

  it("writes the day of an order further ahead with its capital", async () => {
    list = [
      order({
        id: "days",
        orderNumber: "1052",
        requestedTime: hoursAhead(72),
        kitchenAt: hoursAhead(71.5),
      }),
    ];
    show();
    expect(await rowOf("1052")).toHaveTextContent(
      /For [A-Z][a-z]+day, [A-Z][a-z]+ \d+ at \d+:\d\d [AP]M/,
    );
  });

  it("shows no such line for an order for as soon as possible", async () => {
    show();
    await rows();
    expect(screen.queryByText("For later · not to start yet")).toBeNull();
    expect(screen.queryByText(/^For (today|tomorrow)/)).toBeNull();
  });
});
