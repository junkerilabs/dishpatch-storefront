import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { followOrders } from "@/api/follow-orders";
import type { OrderSummaryResponse } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { LiveOrders } from "./live-orders";
import { mostFollowed } from "./use-live-orders";
import { settleMs } from "./use-open-orders";

const address = { search: "" };
const push = vi.fn((href: string) => {
  address.search = href.split("?")[1] ?? "";
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/orders",
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => ({ push, replace: vi.fn() }),
}));

// An owner is signed in, with two locations.
const owner = { status: "signedIn", profile: { id: "o", roles: ["OWNER"] } };
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => owner,
}));

// The stream itself is tested beside its code. Here a test says what it tells.
vi.mock("@/api/follow-orders", () => ({ followOrders: vi.fn() }));
const follow = vi.mocked(followOrders);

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
beforeEach(() => {
  address.search = "";
  push.mockClear();
  follow.mockReset();
  asked = [];
  list = [
    order({
      id: "prep",
      orderNumber: "1042",
      guestName: "Asha G.",
      status: "PREPARING",
      placedAt: minutesAgo(22),
    }),
    order({
      id: "new",
      orderNumber: "1046",
      guestName: "Priya S.",
      specialInstructions: "No peanuts, please",
      placedAt: minutesAgo(1),
    }),
    order({
      id: "ready",
      orderNumber: "1040",
      guestName: "Noor A.",
      status: "READY",
      fulfillment: "DELIVERY",
      payment: "CASH_DUE",
      placedAt: minutesAgo(17),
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
    http.get("*/api/v1/orders", ({ request }) => {
      asked.push(new URL(request.url));
      return HttpResponse.json({ orders: list });
    }),
  );
});

const show = () =>
  render(
    <Providers>
      <LiveOrders />
    </Providers>,
  );
const table = () => screen.findByRole("table", { name: "Open orders" });
const rowOf = async (number: string) =>
  within(await table()).getByRole("row", { name: new RegExp(`#${number}`) });

describe("the live orders list", () => {
  it("fills from one call for every open status, and rows load nothing of their own", async () => {
    show();
    await table();
    expect(asked).toHaveLength(1);
    expect(asked[0].searchParams.getAll("statuses")).toEqual([
      "PENDING",
      "CONFIRMED",
      "PREPARING",
      "READY_FOR_PICKUP",
      "READY",
      "OUT_FOR_DELIVERY",
    ]);
  });

  it("lists new orders first, then the longest wait", async () => {
    show();
    const rows = within(await table())
      .getAllByRole("row")
      .slice(1);
    expect(
      rows.map((row) => /#(\d+)/.exec(row.textContent ?? "")?.[1]),
    ).toEqual(["1046", "1047", "1042", "1040"]);
  });

  it("shows on a row what the kitchen needs", async () => {
    show();
    const row = await rowOf("1046");
    expect(row).toHaveTextContent("Pickup");
    expect(row).toHaveTextContent("1 min ago");
    expect(row).toHaveTextContent("Priya S.");
    expect(row).toHaveTextContent("2 × Example dish · Steamed");
    expect(row).toHaveTextContent("Note: No peanuts, please");
    expect(row).toHaveTextContent("$14.04");
    expect(row).toHaveTextContent("Paid");
    expect(within(row).getByText("New")).toBeVisible();
    expect(
      within(row).getByRole("button", { name: /Start preparing/ }),
    ).toBeVisible();
    // There is no Accept or Decline anywhere.
    expect(screen.queryByRole("button", { name: /Accept|Decline/ })).toBeNull();
    const delivery = await rowOf("1040");
    expect(delivery).toHaveTextContent("Delivery");
    expect(delivery).toHaveTextContent("Cash on delivery");
    expect(
      within(delivery).getByRole("button", { name: /Send out/ }),
    ).toBeVisible();
  });

  it("an unpaid online order has no button, and the row says why", async () => {
    show();
    const row = await rowOf("1047");
    expect(within(row).queryByRole("button")).toBeNull();
    expect(row).toHaveTextContent("Not paid yet");
    expect(row).toHaveTextContent(
      "Waiting for the card payment. It can only wait or be cancelled.",
    );
  });

  it("filters by stage, with counts, and keeps the filter in the address", async () => {
    const user = userEvent.setup();
    const { rerender } = show();
    await table();
    const filter = (name: RegExp) => screen.getByRole("radio", { name });
    expect(filter(/All open 4/)).toBeChecked();
    expect(filter(/New 2/)).toBeVisible();
    expect(filter(/Preparing 1/)).toBeVisible();
    expect(filter(/Ready 1/)).toBeVisible();
    expect(filter(/Out for delivery 0/)).toBeVisible();
    await user.click(filter(/Preparing 1/));
    expect(push).toHaveBeenCalledWith("/admin/orders?show=preparing");
    rerender(
      <Providers>
        <LiveOrders />
      </Providers>,
    );
    const rows = within(await table())
      .getAllByRole("row")
      .slice(1);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent("#1042");
  });

  it("asks for the chosen location's orders only", async () => {
    address.search = "location=loc-east";
    show();
    await table();
    expect(asked[0].searchParams.get("locationId")).toBe("loc-east");
  });

  it("asks for every location when all are in view, and never for one that is not theirs", async () => {
    address.search = "location=loc-someone-elses";
    show();
    await table();
    expect(asked[0].searchParams.get("locationId")).toBeNull();
  });

  it("asks for the only location of someone who has one, though the address names none", async () => {
    owner.profile = {
      id: "s",
      roles: ["STAFF"],
      managedLocationIds: ["loc-maple"],
    } as never;
    show();
    await table();
    expect(asked[0].searchParams.get("locationId")).toBe("loc-maple");
    owner.profile = { id: "o", roles: ["OWNER"] };
  });

  it("names a signed-in customer on the row, as it names a guest", async () => {
    list = [
      // The backend sends a signed-in customer's name in customerName only.
      order({
        id: "member",
        orderNumber: "1050",
        guestName: undefined,
        customerName: "Maya Tamang",
      }),
      order({
        id: "guest",
        orderNumber: "1051",
        guestName: "Dev P.",
        customerName: "Dev P.",
      }),
      // Staff asked for no name at the till.
      order({
        id: "till",
        orderNumber: "1052",
        guestName: undefined,
        channel: "TILL",
      }),
      order({
        id: "other",
        orderNumber: "1053",
        guestName: undefined,
        channel: "OTHER_TILL",
        externalNumber: "1182",
      }),
    ];
    show();
    const table = await screen.findByRole("table");
    expect(within(table).getByRole("row", { name: /1050/ })).toHaveTextContent(
      "Maya Tamang",
    );
    expect(within(table).getByRole("row", { name: /1051/ })).toHaveTextContent(
      "Dev P.",
    );
    expect(within(table).getByRole("row", { name: /1052/ })).toHaveTextContent(
      "Guest",
    );
    const other = within(table).getByRole("row", { name: /1053/ });
    expect(other).toHaveTextContent("Guest");
    expect(other).toHaveTextContent("From the other till, #1182");
    expect(screen.queryByText("Account deleted")).toBeNull();
  });

  it("says so when nothing is open", async () => {
    list = [];
    show();
    expect(
      await screen.findByText(
        "No open orders. New ones show here by themselves.",
      ),
    ).toBeVisible();
  });
});

describe("moving an order along", () => {
  it("reads the order's version and sends it with the next status", async () => {
    const sent: { status: unknown; version: string | null }[] = [];
    server.use(
      http.get("*/api/v1/orders/new", () =>
        HttpResponse.json(list[1], { headers: { ETag: '"4"' } }),
      ),
      http.patch("*/api/v1/orders/new/status", async ({ request }) => {
        sent.push({
          status: ((await request.json()) as { status: string }).status,
          version: request.headers.get("If-Match"),
        });
        list[1] = { ...list[1], status: "PREPARING" };
        return HttpResponse.json(list[1], { headers: { ETag: '"5"' } });
      }),
    );
    const user = userEvent.setup();
    show();
    await user.click(
      within(await rowOf("1046")).getByRole("button", {
        name: /Start preparing/,
      }),
    );
    await waitFor(async () =>
      expect(
        within(await rowOf("1046")).getByRole("button", { name: /Mark ready/ }),
      ).toBeVisible(),
    );
    expect(sent).toEqual([{ status: "PREPARING", version: '"4"' }]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("when someone else pressed first, shows the new status and no error", async () => {
    let changes = 0;
    server.use(
      http.get("*/api/v1/orders/new", () => {
        // A colleague has just started it.
        list[1] = { ...list[1], status: "PREPARING" };
        return HttpResponse.json(list[1], { headers: { ETag: '"5"' } });
      }),
      http.patch("*/api/v1/orders/new/status", () => {
        changes += 1;
        return HttpResponse.json({});
      }),
    );
    const user = userEvent.setup();
    show();
    await user.click(
      within(await rowOf("1046")).getByRole("button", {
        name: /Start preparing/,
      }),
    );
    expect(
      await screen.findByText(
        "Order 1046 was already moved on by someone else: it is now preparing.",
      ),
    ).toBeVisible();
    expect(changes).toBe(0);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      within(await rowOf("1046")).getByRole("button", { name: /Mark ready/ }),
    ).toBeVisible();
  });

  it("when both presses reach the server together, the loser sees the new status too", async () => {
    let reads = 0;
    server.use(
      http.get("*/api/v1/orders/new", () => {
        reads += 1;
        return HttpResponse.json(list[1], { headers: { ETag: '"4"' } });
      }),
      http.patch("*/api/v1/orders/new/status", () => {
        list[1] = { ...list[1], status: "PREPARING" };
        return HttpResponse.json(
          { code: "PRECONDITION_FAILED" },
          { status: 412 },
        );
      }),
    );
    const user = userEvent.setup();
    show();
    await user.click(
      within(await rowOf("1046")).getByRole("button", {
        name: /Start preparing/,
      }),
    );
    expect(
      await screen.findByText(
        /already moved on by someone else: it is now preparing/,
      ),
    ).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(reads).toBe(2);
  });

  it("ignores a press meant for the button that was there a moment ago", async () => {
    follow.mockClear();
    const steps: unknown[] = [];
    server.use(
      http.get("*/api/v1/orders/new", () =>
        HttpResponse.json(list[1], { headers: { ETag: '"4"' } }),
      ),
      http.patch("*/api/v1/orders/new/status", async ({ request }) => {
        steps.push(await request.json());
        return HttpResponse.json({});
      }),
    );
    show();
    await rowOf("1046");
    await waitFor(() => expect(follow).toHaveBeenCalled());
    // Someone else starts it, and the button changes under the finger.
    list[1] = { ...list[1], status: "PREPARING" };
    follow.mock.calls[0][1].onNews();
    const ready = await within(await rowOf("1046")).findByRole("button", {
      name: /Mark ready/,
    });
    fireEvent.click(ready);
    expect(
      await screen.findByText(/already moved on by someone else/),
    ).toBeVisible();
    // Once it has been there for a while, the press is meant.
    await new Promise((done) => setTimeout(done, settleMs));
    expect(steps).toEqual([]);
    fireEvent.click(ready);
    await waitFor(() =>
      expect(steps).toEqual([{ status: "READY_FOR_PICKUP" }]),
    );
  });

  it("takes this person's own next step at once", async () => {
    const steps: { status: string }[] = [];
    server.use(
      http.get("*/api/v1/orders/new", () =>
        HttpResponse.json(list[1], { headers: { ETag: '"4"' } }),
      ),
      http.patch("*/api/v1/orders/new/status", async ({ request }) => {
        const step = (await request.json()) as { status: "PREPARING" };
        steps.push(step);
        list[1] = { ...list[1], ...step };
        return HttpResponse.json(list[1]);
      }),
    );
    show();
    const row = within(await rowOf("1046"));
    fireEvent.click(row.getByRole("button", { name: /Start preparing/ }));
    const ready = await within(await rowOf("1046")).findByRole("button", {
      name: /Mark ready/,
    });
    await waitFor(() => expect(ready).toBeEnabled());
    fireEvent.click(ready);
    await waitFor(() =>
      expect(steps).toEqual([
        { status: "PREPARING" },
        { status: "READY_FOR_PICKUP" },
      ]),
    );
  });

  it("does not show a finished order as new again while its row is held", async () => {
    server.use(
      http.get("*/api/v1/orders/new", () =>
        HttpResponse.json(
          list.find(({ id }) => id === "new"),
          { headers: { ETag: '"5"' } },
        ),
      ),
      http.patch("*/api/v1/orders/new/status", async ({ request }) => {
        const { status } = (await request.json()) as Pick<
          OrderSummaryResponse,
          "status"
        >;
        list = list.flatMap((one) =>
          one.id !== "new"
            ? one
            : status === "PICKED_UP"
              ? []
              : { ...one, status },
        );
        return HttpResponse.json({});
      }),
    );
    const user = userEvent.setup();
    show();
    for (const name of [/Start preparing/, /Mark ready/, /Picked up/])
      await user.click(
        await within(await rowOf("1046")).findByRole("button", { name }),
      );
    const row = await rowOf("1046");
    expect(await within(row).findByText("No longer open")).toBeVisible();
    expect(within(row).queryByRole("button")).toBeNull();
  });

  it("says so when the change fails for another reason", async () => {
    server.use(
      http.get("*/api/v1/orders/new", () =>
        HttpResponse.json(list[1], { headers: { ETag: '"4"' } }),
      ),
      http.patch("*/api/v1/orders/new/status", () =>
        HttpResponse.json(
          { code: "INTERNAL", requestId: "req-7" },
          { status: 500 },
        ),
      ),
    );
    const user = userEvent.setup();
    show();
    await user.click(
      within(await rowOf("1046")).getByRole("button", {
        name: /Start preparing/,
      }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The order was not changed");
    expect(alert).toHaveTextContent("Request ID: req-7");
  });

  it("sends staff to the till when the order has to be paid there first", async () => {
    server.use(
      http.get("*/api/v1/orders/new", () =>
        HttpResponse.json(list[1], { headers: { ETag: '"4"' } }),
      ),
      http.patch("*/api/v1/orders/new/status", () =>
        HttpResponse.json(
          { code: "ORDER_NOT_PAID", title: "Order not paid yet" },
          { status: 422 },
        ),
      ),
    );
    const user = userEvent.setup();
    show();
    await user.click(
      within(await rowOf("1046")).getByRole("button", {
        name: /Start preparing/,
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This order is not paid yet. Take the payment at the till first",
    );
  });
});

describe("keeping up", () => {
  it("says when the list could not be loaded, and offers another try", async () => {
    server.use(
      http.get("*/api/v1/orders", () =>
        HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }),
      ),
    );
    show();
    expect(
      await screen.findByText("The orders could not be loaded"),
    ).toBeVisible();
    expect(screen.getByText("Connection lost")).toBeVisible();
  });
});

describe("orders asked for a set time", () => {
  const hoursAhead = (hours: number) =>
    new Date(Date.now() + hours * 3600_000).toISOString();

  it("says when the order is for and sets later orders apart", async () => {
    list = [
      order({
        id: "later",
        orderNumber: "1050",
        placedAt: minutesAgo(30),
        requestedTime: hoursAhead(26),
        kitchenAt: hoursAhead(25.5),
      }),
      ...list,
    ];
    show();
    const all = within(await table()).getAllByRole("row");
    const heading = all.findIndex((row) =>
      row.textContent?.includes("For later · not to start yet"),
    );
    // Every order for now comes before the heading, the later one after it.
    expect(heading).toBe(all.length - 2);
    expect(all[all.length - 1]).toHaveTextContent("#1050");
    expect(all[all.length - 1]).toHaveTextContent(/For .+ at \d+:\d\d [AP]M/);
  });

  it("keeps an order the kitchen should already start with the ones for now", async () => {
    list = [
      order({
        id: "due",
        orderNumber: "1051",
        requestedTime: hoursAhead(0.25),
        kitchenAt: minutesAgo(5),
      }),
    ];
    show();
    const row = await rowOf("1051");
    expect(row).toHaveTextContent(/For today at|For tomorrow at/);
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

  it("leaves a list of orders for now as it was", async () => {
    show();
    await table();
    expect(screen.queryByText("For later · not to start yet")).toBeNull();
    expect(screen.queryByText(/^For (today|tomorrow)/)).toBeNull();
  });
});

describe("following the orders as they change", () => {
  const told = (locationId: string) =>
    follow.mock.calls.find(([id]) => id === locationId)?.[1];

  it("follows each location in view, and is live once all of them are", async () => {
    show();
    await table();
    expect(follow.mock.calls.map(([id]) => id)).toEqual([
      "loc-east",
      "loc-maple",
    ]);
    expect(screen.getByText(/Updates every 5 seconds/)).toBeVisible();
    act(() => told("loc-east")?.onLive(true));
    expect(screen.queryByText("Live")).not.toBeInTheDocument();
    act(() => told("loc-maple")?.onLive(true));
    expect(screen.getByText("Live")).toBeVisible();
    act(() => told("loc-east")?.onLive(false));
    expect(screen.getByText(/Updates every 5 seconds/)).toBeVisible();
  });

  it("reads the list once for a burst of news", async () => {
    show();
    await table();
    const before = asked.length;
    list = [...list, order({ id: "late", orderNumber: "1099" })];
    for (let i = 0; i < 50; i++) told("loc-maple")?.onNews();
    expect(await screen.findAllByText("#1099")).not.toHaveLength(0);
    expect(asked).toHaveLength(before + 1);
  });

  it("follows only the chosen location, and lets go of it when the screen closes", async () => {
    address.search = "location=loc-maple";
    const { unmount } = show();
    await table();
    expect(follow.mock.calls.map(([id]) => id)).toEqual(["loc-maple"]);
    const leaving = follow.mock.calls[0]?.[2];
    expect(leaving?.aborted).toBe(false);
    unmount();
    expect(leaving?.aborted).toBe(true);
  });

  it("keeps asking where there are more locations than it may follow", async () => {
    server.use(
      http.get("*/api/v1/locations", () =>
        HttpResponse.json({
          content: Array.from({ length: mostFollowed + 1 }, (_, index) => ({
            id: `loc-${index}`,
            name: `Location ${index}`,
          })),
        }),
      ),
    );
    show();
    await table();
    expect(follow).not.toHaveBeenCalled();
    expect(screen.getByText(/Updates every 5 seconds/)).toBeVisible();
  });
});
