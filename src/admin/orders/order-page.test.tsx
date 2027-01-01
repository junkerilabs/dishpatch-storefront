import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
let roles = ["OWNER"];
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => ({
    status: "signedIn",
    profile: { id: "o", roles },
  }),
}));

let zone: string | undefined;
/** Who ordered, as the backend sends it to staff. */
let who: Record<string, unknown>;
let charge: string | undefined;
beforeEach(() => {
  roles = ["OWNER"];
  zone = "Asia/Kathmandu";
  who = {};
  charge = undefined;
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
        ...who,
        totals: {
          currency: "USD",
          total: "13.50",
          subtotal: "13.50",
          serviceCharge: charge,
          ...(who.totals as object | undefined),
        },
        lines: [
          { lineId: "momo", quantity: 1, itemName: "Chicken momo" },
          {
            lineId: "tea",
            quantity: 2,
            itemName: "Tea",
            lineTotal: "7.00",
            discount: { kind: "FREE", units: 1, amount: "3.50" },
          },
        ],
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

describe("where a delivery goes", () => {
  it("writes the whole address, with its state, on one line", async () => {
    who = {
      deliveryAddress: {
        line1: "12 Oak Street",
        line2: "Apt 3",
        city: "Springfield",
        region: "IL",
        postalCode: "62701",
        instructions: "Ring twice",
      },
    };
    show();
    expect(
      await screen.findByText("12 Oak Street, Apt 3, Springfield, IL 62701"),
    ).toBeVisible();
    expect(screen.getByText("Ring twice")).toBeVisible();
  });

  it("writes the address a delivery service sent", async () => {
    who = {
      fulfillment: "PICKUP",
      channel: "GRUBHUB",
      guestAddress: "12 Main St, Apt 3, Austin, TX 78701",
    };
    show();
    const card = within(
      await screen.findByRole("region", { name: "Delivery address" }),
    );
    expect(card.getByText("12 Main St, Apt 3, Austin, TX 78701")).toBeVisible();
  });

  it("has no address card where nobody gave one", async () => {
    who = { fulfillment: "PICKUP", channel: "GRUBHUB" };
    show();
    await screen.findByRole("region", { name: "Guest" });
    expect(
      screen.queryByRole("region", { name: "Delivery address" }),
    ).not.toBeInTheDocument();
  });
});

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

describe("who ordered", () => {
  const guestCard = async () =>
    within(await screen.findByRole("region", { name: "Guest" }));

  it("shows a signed-in customer's name, phone and email", async () => {
    who = {
      customerId: "c-1",
      customer: {
        name: "Maya Tamang",
        phone: "+1 217 555 0188",
        email: "maya@example.test",
      },
    };
    show();
    const card = await guestCard();
    expect(card.getByText("Maya Tamang")).toBeVisible();
    expect(card.getByRole("link", { name: "+1 217 555 0188" })).toHaveAttribute(
      "href",
      "tel:+12175550188",
    );
    expect(
      card.getByRole("link", { name: "maya@example.test" }),
    ).toHaveAttribute("href", "mailto:maya@example.test");
    expect(card.getByText("Signed in when ordering")).toBeVisible();
    expect(card.queryByText("A signed-in customer")).toBeNull();
  });

  it("says a signed-in customer has no phone on their account", async () => {
    who = {
      customerId: "c-1",
      customer: { name: "Maya Tamang", email: "maya@example.test" },
    };
    show();
    const card = await guestCard();
    expect(card.getByText("None on their account")).toBeVisible();
  });

  it("shows a guest as before", async () => {
    const guest = {
      name: "Dev P.",
      phone: "+1 217 555 0123",
      email: "dev@example.test",
    };
    who = { guest, customer: guest };
    show();
    const card = await guestCard();
    expect(card.getByText("Dev P.")).toBeVisible();
    expect(card.getByRole("link", { name: "+1 217 555 0123" })).toBeVisible();
    expect(card.getByText("dev@example.test")).toBeVisible();
    expect(card.queryByText("Signed in when ordering")).toBeNull();
  });

  it("calls a guest who gave nothing a guest, not a deleted account", async () => {
    who = { channel: "OTHER_TILL", externalNumber: "1182", guest: {} };
    show();
    const card = await guestCard();
    expect(card.getByText("No name, phone or email was given.")).toBeVisible();
    expect(card.queryByText(/deleted/)).toBeNull();
    expect(screen.getByText("Taken at the other till")).toBeVisible();
  });

  it("shows no stand-in details of a guest who deleted their account", async () => {
    who = {
      channel: "WEBSITE",
      guest: { name: "Deleted customer", phone: "+10000000000" },
    };
    show();
    const card = await guestCard();
    expect(card.getByText(/has deleted their account/)).toBeVisible();
    expect(card.queryByText("+10000000000")).toBeNull();
  });

  it("says which details a guest at the till left out", async () => {
    const guest = { name: "Maya T." };
    who = { channel: "TILL", guest, customer: guest };
    show();
    const card = await guestCard();
    expect(card.getByText("Maya T.")).toBeVisible();
    expect(card.getAllByText("None given")).toHaveLength(2);
  });

  it("says the details are gone once the customer deleted their account", async () => {
    who = { customerId: "c-1" };
    show();
    expect(
      (await guestCard()).getByText(/has deleted their account/),
    ).toBeVisible();
  });
});

describe("where the order came from", () => {
  const guest = { name: "Dev P.", phone: "+12175550123" };

  it("says when it was placed in the app", async () => {
    who = { channel: "APP", fulfillment: "PICKUP", guest, customer: guest };
    show();
    expect(
      await screen.findByText(/^Pickup · From the app · placed Jul 1/),
    ).toBeVisible();
    expect(screen.getByText("Placed by the guest in the app")).toBeVisible();
  });

  it("does not blame a deleted account for a walk-in at the till", async () => {
    who = {
      channel: "TILL",
      fulfillment: "FOR_HERE",
      label: "Table 4",
      guest: {},
    };
    show();
    expect(
      await screen.findByText(/^For here · From the till · placed/),
    ).toBeVisible();
    expect(screen.getByText("Taken at the till")).toBeVisible();
    const card = within(screen.getByRole("region", { name: "Guest" }));
    expect(card.getByText("Table 4")).toBeVisible();
    expect(card.getByText("No name, phone or email was given.")).toBeVisible();
    expect(card.queryByText(/deleted their account/)).toBeNull();
  });

  it("shows the table, its guests and the service charge", async () => {
    who = {
      channel: "TILL",
      fulfillment: "FOR_HERE",
      table: { id: "t7", name: "7" },
      guests: 6,
      serviceCharge: { percent: "18.00", origin: "GUESTS" },
    };
    charge = "2.43";
    show();
    expect(
      await screen.findByText(/^Table 7 · 6 guests · From the till · placed/),
    ).toBeVisible();
    expect(screen.getByText("Service charge 18%")).toBeVisible();
    expect(screen.getByText("$2.43")).toBeVisible();
  });

  it("names the place outside that an order was copied from", async () => {
    who = {
      channel: "OTHER_TILL",
      externalNumber: "8841",
      fulfillment: "PICKUP",
    };
    show();
    expect(
      await screen.findByText(
        /^Pickup · From the other till, #8841 · placed Jul 1/,
      ),
    ).toBeVisible();
    expect(screen.getByText("Taken at the other till")).toBeVisible();
    const card = within(screen.getByRole("region", { name: "Guest" }));
    expect(card.getByText("No name, phone or email was given.")).toBeVisible();
    expect(card.queryByText(/deleted their account/)).toBeNull();
  });

  it("says nothing about an order from the website", async () => {
    who = { channel: "WEBSITE", fulfillment: "PICKUP", guest };
    show();
    expect(await screen.findByText(/^Pickup · placed Jul 1/)).toBeVisible();
    expect(screen.getByText("Placed by the guest")).toBeVisible();
  });
});

describe("a finished order paid in cash", () => {
  it.each([
    ["PICKED_UP", "PICKUP", "CASH_ON_PICKUP"],
    ["DELIVERED", "DELIVERY", "CASH_ON_DELIVERY"],
  ])(
    "%s is shown as paid in cash, with no card refund anywhere",
    async (status, fulfillment, paymentMethod) => {
      who = { status, fulfillment, paymentMethod };
      show();
      const payment = await screen.findByRole("region", { name: "Payment" });
      expect(within(payment).getByText("Paid in cash")).toBeVisible();
      expect(
        screen.getByText(/It was paid in cash, so give money back by hand/),
      ).toBeVisible();
      expect(screen.queryByText(/use a refund/)).toBeNull();
      const refunds = screen.getByRole("region", { name: "Refunds" });
      expect(
        within(refunds).getByText(/Give the\s+money back by hand/),
      ).toBeVisible();
      expect(screen.queryByRole("button", { name: /Refund/ })).toBeNull();
      expect(screen.queryByText(/goes back to the card/)).toBeNull();
    },
  );

  it("a finished card order still points to a refund", async () => {
    who = { status: "PICKED_UP", paymentMethod: "ONLINE" };
    show();
    const payment = await screen.findByRole("region", { name: "Payment" });
    expect(within(payment).getByText("Paid")).toBeVisible();
    expect(screen.getByText(/To give money back, use a refund/)).toBeVisible();
    expect(screen.getByText(/goes back to the card/)).toBeVisible();
  });
});

describe("an order paid in cash at the till", () => {
  const till = { status: "CONFIRMED", paymentMethod: "CASH_AT_TILL" };

  it.each(["STAFF", "MANAGER", "OWNER"])(
    "tells %s that the cash goes back at the till before a cancel",
    async (role) => {
      roles = [role];
      who = till;
      show();
      const payment = await screen.findByRole("region", { name: "Payment" });
      expect(
        within(payment).getByText("Paid in cash at the till"),
      ).toBeVisible();
      const next = screen.getByRole("region", { name: "Next step" });
      expect(
        within(next).getByRole("button", { name: "Start preparing" }),
      ).toBeEnabled();
      expect(
        within(next).getByText(/given all of the cash back/),
      ).toBeVisible();
      expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull();
      expect(screen.queryByRole("button", { name: /Refund/ })).toBeNull();
      expect(screen.queryByText(/\bcard\b(?! to\s+refund)/)).toBeNull();
    },
  );

  it("lists the payments of an order that was paid in parts", async () => {
    roles = ["MANAGER"];
    who = {
      status: "CONFIRMED",
      channel: "TILL",
      paymentMethod: "SPLIT",
      tenders: [
        { id: "1", kind: "PAYMENT", type: "CASH", amount: "5.25" },
        {
          id: "2",
          kind: "PAYMENT",
          type: "CARD",
          amount: "9.25",
          tip: "4.00",
        },
        { id: "3", kind: "REFUND", type: "CASH", amount: "5.25" },
      ],
    };
    show();
    const payment = await screen.findByRole("region", { name: "Payment" });
    expect(within(payment).getByText("Paid in several payments")).toBeVisible();
    expect(within(payment).getByText("Card, $4.00 tip")).toBeVisible();
    expect(within(payment).getByText("−$5.25")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Refund/ })).toBeNull();
    expect(
      screen.getByText(/gives each of them back at the till/),
    ).toBeVisible();
  });

  it("can be cancelled once all the cash went back", async () => {
    who = { ...till, payment: "REFUNDED" };
    show();
    const next = await screen.findByRole("region", { name: "Next step" });
    await userEvent.click(
      within(next).getByRole("button", { name: "Cancel order" }),
    );
    expect(
      await screen.findByText("This order is already refunded in full."),
    ).toBeVisible();
  });
});

it("says what staff took off one dish", async () => {
  show();
  const items = await screen.findByRole("region", { name: "Items" });
  expect(within(items).getByText("Tea").closest("li")).toHaveTextContent(
    "2 × Tea$7.00Free (1 of 2)-$3.50",
  );
});

it("says who bought without sales tax", async () => {
  who = {
    totals: {
      currency: "USD",
      subtotal: "28.00",
      tax: "0.00",
      total: "28.00",
      taxExemption: { name: "Lincoln School", number: "E-123456" },
    },
  };
  show();
  expect(await screen.findByText("Tax exempt")).toBeVisible();
  expect(screen.getByText("Lincoln School, No. E-123456")).toBeVisible();
});

it("says what a coupon and points took off an order from a till", async () => {
  who = {
    totals: {
      currency: "USD",
      subtotal: "30.00",
      discount: "8.00",
      total: "22.00",
      rewards: [
        { kind: "COUPON", name: "SAVE10", amount: "3.00" },
        { kind: "POINTS", points: 100, amount: "5.00" },
      ],
    },
  };
  show();
  expect(await screen.findByText("Coupon SAVE10")).toBeVisible();
  expect(screen.getByText("$3.00 of the discount")).toBeVisible();
  expect(screen.getByText("100 points")).toBeVisible();
  expect(screen.getByText("$5.00 of the discount")).toBeVisible();
});

describe("cancelling an order that is paid by card", () => {
  const nextStep = async () =>
    within(await screen.findByRole("region", { name: "Next step" }));
  const paidByCard = { status: "CONFIRMED", paymentMethod: "ONLINE" };

  it.each(["MANAGER", "OWNER"])("is offered to %s", async (role) => {
    roles = [role];
    who = paidByCard;
    show();
    expect(
      (await nextStep()).getByRole("button", { name: "Cancel order" }),
    ).toBeEnabled();
  });

  it("is not offered to staff, who are told who can", async () => {
    roles = ["STAFF"];
    who = paidByCard;
    show();
    const card = await nextStep();
    expect(card.getByText(/only a manager or an owner can/)).toBeVisible();
    expect(card.queryByRole("button", { name: "Cancel order" })).toBeNull();
  });

  it("does not stop staff from cancelling an order paid at pickup", async () => {
    roles = ["STAFF"];
    who = {
      status: "CONFIRMED",
      paymentMethod: "CASH_ON_PICKUP",
      payment: "CASH_DUE",
    };
    show();
    expect(
      (await nextStep()).getByRole("button", { name: "Cancel order" }),
    ).toBeEnabled();
  });
});

it("shows how a print asked for again ended, once it is on record", async () => {
  let asked = 0;
  server.use(
    http.post("*/api/v1/locations/:location/orders/:order/print-jobs", () => {
      asked = 1;
      return new HttpResponse(null, { status: 202 });
    }),
    http.get("*/api/v1/locations/:location/orders/:order/print-jobs", () => {
      // The printer takes a while: the first look after the press is too soon.
      const done = asked && ++asked > 2;
      return HttpResponse.json({
        content: [
          ...(done
            ? [
                {
                  id: "p2",
                  document: "KITCHEN_TICKET",
                  outcome: "NOT_RECEIVED",
                  createdAt: "2026-07-01T16:20:00Z",
                },
              ]
            : []),
          {
            id: "p1",
            document: "CUSTOMER_RECEIPT",
            outcome: "PRINTED",
            createdAt: "2026-07-01T16:01:00Z",
          },
        ],
      });
    }),
  );
  show();
  expect(await screen.findByText(/^Last print: /)).toHaveTextContent("Printed");
  await userEvent.click(
    screen.getByRole("button", { name: "Print ticket again" }),
  );
  expect(
    await screen.findByText(
      "Never reached the printer",
      {},
      { timeout: 5_000 },
    ),
  ).toBeVisible();
});
