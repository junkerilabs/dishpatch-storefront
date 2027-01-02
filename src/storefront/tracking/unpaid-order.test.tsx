import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { expect, test, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { TrackOrder } from "./track-order";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/orders/lookup",
  useSearchParams: () => new URLSearchParams("token=link-1"),
}));
vi.mock("@/api/session", () => ({
  useSession: () => ({ status: "signedOut" }),
}));
vi.mock("@/storefront/ordering/card-payment", () => ({
  CardPayment: ({ credit }: { credit?: { amount: string } }) => (
    <p>{`Card form, credit ${credit?.amount ?? "none"}`}</p>
  ),
}));

const note = "Credit cards add a 3% surcharge. Debit cards do not.";
const show = (totals: object) => {
  server.use(
    http.get("*/api/v1/orders/lookup/link-1", () =>
      HttpResponse.json({
        id: "order-1",
        orderNumber: "A-200",
        status: "PENDING",
        fulfillment: "PICKUP",
        payment: "AWAITING_CARD_PAYMENT",
        totals: { subtotal: "12.50", tax: "1.00", currency: "USD", ...totals },
      }),
    ),
  );
  render(
    <Providers>
      <TrackOrder location={undefined} />
    </Providers>,
  );
};

test.each([
  ["before any card was tried", { total: "13.50" }],
  [
    "after a credit card was refused",
    { total: "13.91", creditCardSurcharge: "0.41" },
  ],
])(
  "an unpaid order names the surcharge before it is paid, %s",
  async (_, totals) => {
    show({
      ...totals,
      creditCardWouldAdd: { amount: "0.41", disclosure: note },
    });
    expect(await screen.findByText(`${note} ($0.41)`)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Pay by card" }));
    expect(screen.getByText("Card form, credit 13.91")).toBeVisible();
  },
);

test("an unpaid order with no surcharge says nothing of one", async () => {
  show({ total: "13.50" });
  await userEvent.click(
    await screen.findByRole("button", { name: "Pay by card" }),
  );
  expect(screen.getByText("Card form, credit none")).toBeVisible();
  expect(screen.queryByText(/surcharge/)).toBeNull();
});
