import { render, screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { OrderPage } from "./order-page";

const id = "00000000-0000-4000-8000-000000000100";
vi.mock("next/navigation", () => ({
  useParams: () => ({ id }),
  usePathname: () => `/admin/orders/${id}`,
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => ({
    status: "signedIn",
    profile: { id: "o", roles: ["OWNER"] },
  }),
}));

let zone: string | undefined;
beforeEach(() => {
  zone = "Asia/Kathmandu";
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [{ id: "loc-maple", name: "Maple Avenue", timeZone: zone }],
      }),
    ),
    http.get(`*/api/v1/orders/${id}`, () =>
      HttpResponse.json({
        id,
        orderNumber: "A-101",
        locationId: "loc-maple",
        status: "COMPLETED",
        fulfillmentType: "PICKUP",
        payment: "PAID",
        placedAt: "2026-07-01T16:00:00Z",
        totals: { currency: "USD", total: "13.50", subtotal: "13.50" },
        lines: [{ lineId: "momo", quantity: 1, itemName: "Chicken momo" }],
        history: [
          {
            status: "CONFIRMED",
            changedAt: "2026-07-01T16:05:00Z",
          },
        ],
      }),
    ),
    http.get(`*/api/v1/orders/${id}/refunds`, () =>
      HttpResponse.json({
        currency: "USD",
        total: "13.50",
        refunded: "13.50",
        pending: "0.00",
        remaining: "0.00",
        refunds: [
          {
            id: "r1",
            amount: "13.50",
            currency: "USD",
            status: "SUCCEEDED",
            reason: "An item was missing",
            requestedAt: "2026-07-01T17:30:00Z",
          },
        ],
      }),
    ),
    http.get(`*/api/v1/orders/${id}/disputes`, () => HttpResponse.json([])),
    http.get("*/api/v1/locations/:location/orders/:order/print-jobs", () =>
      HttpResponse.json({
        content: [
          {
            id: "p1",
            document: "KITCHEN_TICKET",
            status: "PRINTED",
            createdAt: "2026-07-01T16:01:00Z",
          },
        ],
      }),
    ),
  );
});

const show = () =>
  render(
    <Providers>
      <OrderPage />
    </Providers>,
  );

describe("an order's times", () => {
  it("are all on the restaurant's clock, whatever the device uses", async () => {
    show();
    // 16:00 UTC is 9:45 in the evening in Kathmandu, a zone no test machine
    // is set to.
    expect(
      await screen.findByText(/placed Jul 1, 2026, 9:45 PM/),
    ).toBeVisible();
    const history = screen.getByRole("region", { name: "History" });
    expect(within(history).getByText("Jul 1, 2026, 9:45 PM")).toBeVisible();
    expect(within(history).getByText("Jul 1, 2026, 9:50 PM")).toBeVisible();
    expect(await screen.findByText(/Jul 1, 2026, 11:15 PM/)).toBeVisible();
    expect(await screen.findByText(/Jul 1, 2026, 9:46 PM/)).toBeVisible();
    // Nothing shows the same moments on another clock.
    expect(screen.queryByText(/Jul 1, 2026, 4:00 PM/)).not.toBeInTheDocument();
  });
});
