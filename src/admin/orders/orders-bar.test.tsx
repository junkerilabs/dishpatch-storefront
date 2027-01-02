import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AdminLocation,
  OrderSummaryResponse,
  PrinterResponse,
} from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { OrdersBar } from "./orders-bar";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/orders",
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

let roles = ["MANAGER"];
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => ({
    status: "signedIn",
    profile: { id: "p", roles, managedLocationIds: ["loc"] },
  }),
}));

// The browser's sound, stood in for: what matters is when it is asked for.
const sound = vi.hoisted(() => ({
  ring: vi.fn(),
  unlockSound: vi.fn(async () => true),
  pressedBefore: vi.fn(() => true),
}));
vi.mock("./order-sound", () => sound);

const fresh = (id: string): OrderSummaryResponse => ({
  id,
  orderNumber: id,
  status: "CONFIRMED",
});

let place: AdminLocation;
let printers: PrinterResponse[];
let kitchenCopies: number;
let closures: { until?: string }[];
beforeEach(() => {
  localStorage.clear();
  document.title = "Orders";
  roles = ["MANAGER"];
  sound.ring.mockClear();
  sound.unlockSound.mockClear();
  sound.unlockSound.mockResolvedValue(true);
  sound.pressedBefore.mockReturnValue(true);
  place = {
    id: "loc",
    timeZone: "America/Chicago",
    acceptingOrders: true,
    autoAcceptOrders: true,
  };
  printers = [{ id: "p1", role: "KITCHEN", online: true, problems: [] }];
  kitchenCopies = 1;
  closures = [];
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [{ id: "loc", name: "Downtown", openNow: true }],
      }),
    ),
    http.get("*/api/v1/admin/locations/loc", () =>
      roles.includes("STAFF")
        ? HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })
        : HttpResponse.json(place),
    ),
    http.post("*/api/v1/admin/locations/loc/closure", async ({ request }) => {
      const body = (await request.json()) as { until?: string };
      closures.push(body);
      place = { ...place, closedUntil: body.until };
      return HttpResponse.json(place);
    }),
    http.delete("*/api/v1/admin/locations/loc/closure", () => {
      place = { ...place, closedUntil: undefined };
      return HttpResponse.json(place);
    }),
    http.get("*/api/v1/locations/loc/printers", () =>
      HttpResponse.json({ content: printers }),
    ),
    http.get("*/api/v1/locations/loc/printer-settings", () =>
      HttpResponse.json({ autoPrint: "ON_PLACED", kitchenCopies }),
    ),
  );
});

const bar = (orders: OrderSummaryResponse[], loaded = true) => (
  <Providers>
    <OrdersBar orders={orders} loaded={loaded} />
  </Providers>
);
const soundSwitch = () =>
  screen.getByRole("switch", { name: "New order sound" });

describe("the sound for new orders", () => {
  it("is off until the switch is pressed, which plays it once to show it", async () => {
    const user = userEvent.setup();
    render(bar([]));
    expect(soundSwitch()).toHaveAttribute("aria-checked", "false");
    await user.click(soundSwitch());
    expect(soundSwitch()).toHaveAttribute("aria-checked", "true");
    expect(sound.unlockSound).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(sound.ring).toHaveBeenCalledTimes(1));
    expect(localStorage.getItem("dp-order-sound")).toBe("1");
  });

  it("sounds once for a new order, also with a second tab open", async () => {
    localStorage.setItem("dp-order-sound", "1");
    const one = render(bar([fresh("waiting")]));
    const two = render(bar([fresh("waiting")]));
    await waitFor(() => expect(sound.unlockSound).toHaveBeenCalledTimes(2));
    // The order already waiting when the list opened is not news.
    expect(sound.ring).not.toHaveBeenCalled();

    one.rerender(bar([fresh("waiting"), fresh("new")]));
    two.rerender(bar([fresh("waiting"), fresh("new")]));
    await waitFor(() => expect(sound.ring).toHaveBeenCalledTimes(1));
    // The same list again, and an order moved on, make no sound.
    one.rerender(bar([fresh("new")]));
    two.rerender(bar([fresh("new")]));
    await new Promise((done) => setTimeout(done, 20));
    expect(sound.ring).toHaveBeenCalledTimes(1);
  });

  it("makes no sound while switched off, or before the list has loaded", async () => {
    const view = render(bar([], false));
    view.rerender(bar([fresh("a")], false));
    view.rerender(bar([fresh("a")]));
    view.rerender(bar([fresh("a"), fresh("b")]));
    await new Promise((done) => setTimeout(done, 20));
    expect(sound.ring).not.toHaveBeenCalled();
  });

  it("says when the browser holds the sound back, until the page is pressed", async () => {
    localStorage.setItem("dp-order-sound", "1");
    sound.pressedBefore.mockReturnValue(false);
    const view = render(bar([]));
    expect(
      await screen.findByText(/Tap anywhere to turn on sound/),
    ).toBeVisible();
    expect(soundSwitch()).toHaveAttribute("aria-checked", "true");
    // Held back, a new order is not claimed: another tab may sound for it.
    view.rerender(bar([fresh("a")]));
    expect(sound.ring).not.toHaveBeenCalled();
    expect(localStorage.getItem("dp-orders-rung")).toBeNull();

    fireEvent.pointerDown(document.body);
    await waitFor(() =>
      expect(screen.queryByText(/turn on sound|Sound is blocked/)).toBeNull(),
    );
  });

  it("says when the browser will not play sound at all", async () => {
    sound.unlockSound.mockResolvedValue(false);
    const user = userEvent.setup();
    render(bar([]));
    await user.click(soundSwitch());
    expect(
      await screen.findByText(
        /Sound is blocked\. Check that this tab isn’t muted/,
      ),
    ).toBeVisible();
    expect(sound.ring).not.toHaveBeenCalled();
  });

  it("puts the count of new orders in the tab's title, and takes it out on leaving", () => {
    const view = render(bar([fresh("a"), fresh("b")]));
    expect(document.title).toBe("(2) Orders");
    view.rerender(bar([fresh("a")]));
    expect(document.title).toBe("(1) Orders");
    view.unmount();
    expect(document.title).toBe("Orders");
  });
});

describe("pausing online orders", () => {
  it("pauses for the time picked, says until when, and opens again with one press", async () => {
    const user = userEvent.setup();
    render(bar([]));
    expect(await screen.findByText(/Auto-accepting orders/)).toBeVisible();
    await user.click(
      await screen.findByRole("button", { name: "Pause online ordering" }),
    );
    const before = Date.now();
    const first = screen.getByRole("button", { name: "30 minutes" });
    expect(first).toHaveFocus();
    expect(screen.getByRole("button", { name: "1 hour" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Rest of today" })).toBeVisible();
    await user.click(first);

    expect(
      await screen.findByText(
        /Online ordering is paused until \d+:\d\d\s[AP]M/,
      ),
    ).toBeVisible();
    expect(closures).toHaveLength(1);
    const until = new Date(closures[0].until ?? "").getTime();
    expect(until).toBeGreaterThanOrEqual(before + 30 * 60_000);
    expect(until).toBeLessThan(before + 31 * 60_000);

    await user.click(
      screen.getByRole("button", { name: "Resume online ordering" }),
    );
    expect(
      await screen.findByRole("button", { name: "Pause online ordering" }),
    ).toBeVisible();
    expect(screen.queryByText(/paused until/)).toBeNull();
  });

  it("can be called off before a time is picked", async () => {
    const user = userEvent.setup();
    render(bar([]));
    await user.click(
      await screen.findByRole("button", { name: "Pause online ordering" }),
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      screen.getByRole("button", { name: "Pause online ordering" }),
    ).toBeVisible();
    expect(closures).toHaveLength(0);
  });

  it("shows a pause someone else started", async () => {
    place.closedUntil = new Date(Date.now() + 40 * 60_000).toISOString();
    render(bar([]));
    expect(
      await screen.findByText(/Online ordering is paused until/),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Resume online ordering" }),
    ).toBeVisible();
  });

  it("says why when the backend refuses, and stays as it was", async () => {
    server.use(
      http.post("*/api/v1/admin/locations/loc/closure", () =>
        HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }),
      ),
    );
    const user = userEvent.setup();
    render(bar([]));
    await user.click(
      await screen.findByRole("button", { name: "Pause online ordering" }),
    );
    await user.click(screen.getByRole("button", { name: "1 hour" }));
    expect(
      await screen.findByText("Online ordering was not paused"),
    ).toBeVisible();
    expect(screen.queryByText(/paused until/)).toBeNull();
  });

  it("is not offered to kitchen staff, who still have the sound and the printer", async () => {
    roles = ["STAFF"];
    // The backend refuses staff the print settings, so they are not asked for.
    const asked = vi.fn();
    server.use(
      http.get("*/api/v1/locations/loc/printer-settings", () => {
        asked();
        return HttpResponse.json({ code: "ACCESS_DENIED" }, { status: 403 });
      }),
    );
    render(bar([]));
    expect(await screen.findByText(/Kitchen printer online/)).toBeVisible();
    expect(asked).not.toHaveBeenCalled();
    expect(soundSwitch()).toBeVisible();
    expect(screen.queryByRole("button", { name: /Pause/ })).toBeNull();
  });
});

describe("the printer line", () => {
  it("says the printer is online and prints each ticket", async () => {
    render(bar([]));
    expect(
      await screen.findByText("kitchen printer online, prints every order"),
    ).toBeVisible();
  });

  it("promises no ticket where the kitchen's copies are set to none", async () => {
    kitchenCopies = 0;
    render(bar([]));
    expect(await screen.findByText("kitchen printer online")).toBeVisible();
    // Also once the settings have been read.
    await new Promise((done) => setTimeout(done, 50));
    expect(screen.queryByText(/a ticket prints/)).toBeNull();
  });

  it("shows the cause of printer trouble", async () => {
    printers = [
      { id: "p1", role: "KITCHEN", online: true, problems: ["OUT_OF_PAPER"] },
    ];
    render(bar([]));
    expect(
      await screen.findByText("kitchen printer is out of paper"),
    ).toBeVisible();
  });

  it("says nothing of printers when they cannot be read", async () => {
    server.use(
      http.get("*/api/v1/locations/loc/printers", () =>
        HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }),
      ),
    );
    render(bar([]));
    expect(await screen.findByText(/Auto-accepting orders/)).toBeVisible();
    expect(screen.queryByText(/printer/)).toBeNull();
  });
});
