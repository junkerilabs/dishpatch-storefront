import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  PaymentAccountResponse,
  PayoutSummaryResponse,
  ProfileResponse,
} from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { Payments } from "./payments";
import { PayoutPage } from "./payout-page";

const address = { search: "location=loc-maple" };
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/payments",
  useParams: () => ({ id: "po_1" }),
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
const signedIn = {
  status: "signedIn",
  profile: { id: "o", roles: ["OWNER"] } as ProfileResponse,
};
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => signedIn,
}));

const usd = (amount: string) => ({ amount, currency: "USD" });
const bank = { name: "Example Bank", last4: "6789" };
const payout = (
  id: string,
  status: string,
  more: object = {},
): PayoutSummaryResponse =>
  ({
    payout: {
      id,
      status,
      amount: usd("2418.60"),
      arrivalDate: "2026-12-24",
      bank,
      ...more,
    },
    parts: {
      payments: 71,
      sales: usd("2510.20"),
      fees: usd("-71.60"),
      refunds: usd("-20.00"),
      disputes: usd("0.00"),
    },
  }) as PayoutSummaryResponse;

let account: PaymentAccountResponse;
let payouts: PayoutSummaryResponse[];
let feePayer: string;
let called: string[];
beforeEach(() => {
  address.search = "location=loc-maple";
  signedIn.profile = { id: "o", roles: ["OWNER"] };
  account = {
    state: "ACTIVE",
    accountId: "acct_1",
    chargesEnabled: true,
    payoutsEnabled: true,
    requirementsDue: [],
  };
  payouts = [payout("po_1", "IN_TRANSIT"), payout("po_2", "PAID")];
  feePayer = "CUSTOMER_SERVICE_FEE_AND_SURCHARGE";
  called = [];
  const seen = (name: string) => called.push(name);
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [
          {
            id: "loc-maple",
            name: "Maple Avenue",
            timeZone: "America/Chicago",
          },
        ],
      }),
    ),
    http.get("*/api/v1/admin/locations/:id/payments/account", () => {
      seen("account");
      return HttpResponse.json(account);
    }),
    http.get("*/api/v1/admin/locations/:id/payments/overview", () => {
      seen("overview");
      return HttpResponse.json({
        nextPayout: payouts[0]?.payout,
        processing: [usd("1206.35")],
        month: {
          from: "2026-12-01",
          cardSales: usd("41860.20"),
          paidOut: usd("38912.40"),
          payouts: 17,
          processingFees: usd("1214.08"),
        },
      });
    }),
    http.get("*/api/v1/admin/locations/:id/payments/payouts", ({ request }) => {
      seen("payouts");
      const cursor = new URL(request.url).searchParams.get("cursor");
      return HttpResponse.json(
        cursor
          ? { payouts: [payout("po_9", "PAID")] }
          : { payouts, nextCursor: payouts.length ? "next" : undefined },
      );
    }),
    http.get("*/api/v1/admin/locations/:id/payments/payouts/:payout", () =>
      HttpResponse.json({
        ...payouts[0],
        entries: [
          {
            id: "t1",
            kind: "SALE",
            orderId: "order-1",
            orderNumber: "A-101",
            at: "2026-12-22T18:40:00Z",
            amount: usd("46.20"),
            fee: usd("-1.64"),
          },
          { id: "t2", kind: "FEE", amount: usd("-2.00") },
        ],
      }),
    ),
    http.get("*/api/v1/refunds", ({ request }) => {
      seen(`refunds ${new URL(request.url).searchParams.get("locationId")}`);
      return HttpResponse.json({
        refunds: [
          {
            id: "r1",
            orderId: "order-1",
            orderNumber: "A-101",
            amount: usd("13.50"),
            reason: "Missing item",
            requestedAt: "2026-12-22T19:10:00Z",
            status: "SUCCEEDED",
          },
          {
            id: "r2",
            orderId: "order-2",
            orderNumber: "A-102",
            amount: usd("46.90"),
            requestedAt: "2026-12-21T19:10:00Z",
            status: "FAILED",
            source: "STRIPE_DASHBOARD",
          },
        ],
      });
    }),
    http.get("*/api/v1/payments/flagged", () =>
      HttpResponse.json({
        content: [
          {
            paymentId: "p1",
            orderId: "order-1",
            locationId: "loc-maple",
            amount: "186.40",
            currency: "USD",
            flagReason: "The order was canceled before this payment arrived.",
          },
          {
            paymentId: "p2",
            orderId: "order-9",
            locationId: "loc-other",
            amount: "31.20",
            currency: "USD",
            flagReason: "Somewhere else.",
          },
        ],
        page: { size: 50, number: 0, totalElements: 2, totalPages: 1 },
      }),
    ),
    http.get("*/api/v1/locations/:id/fees", () => {
      seen("fees");
      return HttpResponse.json({
        feePayer,
        effectiveFeePayer: feePayer,
        surchargeGap: [
          {
            card: "CREDIT",
            feePayer: "CUSTOMER_SERVICE_FEE_AND_SURCHARGE",
            customerPays: "45.49",
            serviceFee: "0.99",
            creditCardSurcharge: "1.20",
            dishpatchFee: "0.99",
            estimatedProcessingFee: "1.62",
            restaurantKeeps: "42.68",
          },
        ],
      });
    }),
  );
});

const show = () =>
  render(
    <Providers>
      <Payments />
    </Providers>,
  );

describe("an owner with a working account", () => {
  it("sees the next payout, what is processing and this month", async () => {
    show();
    const band = await screen.findByLabelText("Payout summary");
    expect(within(band).getByText("$2,418.60")).toBeVisible();
    expect(band).toHaveTextContent(
      "Thursday, December 24 to Example Bank ending 6789",
    );
    expect(within(band).getByText("$1,206.35")).toBeVisible();
    expect(band).toHaveTextContent("$38,912.4017 payouts");
    expect(band).toHaveTextContent("$1,214.08on $41,860.20 of card sales");
    expect(screen.getByText("Payouts on")).toBeVisible();
    expect(screen.getByRole("link", { name: /Open Stripe/ })).toHaveAttribute(
      "href",
      "https://dashboard.stripe.com/",
    );
  });

  it("lists the payouts with what adds up to each, and loads older ones", async () => {
    const user = userEvent.setup();
    show();
    const card = await screen.findByRole("region", { name: "Payouts" });
    expect(
      await within(card).findByText("To Example Bank ending 6789"),
    ).toBeVisible();
    const rows = within(card).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(
      // The year shows only once the day is in another year.
      /^Dec 24(, 2026)?71\$2,510\.20−\$71\.60−\$20\.00\$2,418\.60In transit$/,
    );
    expect(rows[1]).toHaveTextContent("Paid");
    expect(
      within(rows[0]).getByRole("link", { name: /^Dec 24/ }),
    ).toHaveAttribute(
      "href",
      "/admin/payments/payouts/po_1?location=loc-maple",
    );
    await user.click(
      within(card).getByRole("button", { name: "Show older payouts" }),
    );
    expect(await within(card).findAllByRole("row")).toHaveLength(4);
  });

  it.each([
    ["PENDING", "Scheduled"],
    ["IN_TRANSIT", "In transit"],
    ["PAID", "Paid"],
    ["FAILED", "Failed"],
    ["CANCELED", "Canceled"],
  ])("shows a %s payout as %s", async (status, label) => {
    payouts = [payout("po_1", status)];
    show();
    const card = await screen.findByRole("region", { name: "Payouts" });
    expect(await within(card).findByText(label)).toBeVisible();
  });

  it("says why the bank refused a payout", async () => {
    payouts = [
      payout("po_1", "FAILED", {
        failureReason: "The bank account is closed.",
      }),
    ];
    show();
    expect(
      await screen.findByText("Last payout rejected by bank"),
    ).toBeVisible();
    expect(screen.getByText("The bank account is closed.")).toBeVisible();
  });

  it("says so when there is no payout yet", async () => {
    payouts = [];
    show();
    expect(await screen.findByText(/No payouts yet/)).toBeVisible();
    const band = screen.getByLabelText("Payout summary");
    expect(band).toHaveTextContent("None");
  });

  it("lists recent refunds, each to its order", async () => {
    show();
    // The card moves to the side column once the account is known, so it is
    // looked up again until its refunds are in.
    const items = await waitFor(() =>
      within(
        screen.getByRole("region", { name: "Recent refunds" }),
      ).getAllByRole("listitem"),
    );
    expect(items[0]).toHaveTextContent("A-101");
    expect(items[0]).toHaveTextContent("Missing item$13.50");
    expect(within(items[0]).getByRole("link")).toHaveAttribute(
      "href",
      "/admin/orders/order-1?location=loc-maple",
    );
    expect(items[1]).toHaveTextContent("No reason given · issued in Stripe");
    expect(items[1]).toHaveTextContent("Failed");
    expect(called).toContain("refunds loc-maple");
  });

  it("shows what needs a person, for this location only", async () => {
    show();
    const card = await screen.findByRole("region", { name: "Action needed" });
    expect(
      await within(card).findByText("$186.40 payment flagged"),
    ).toBeVisible();
    expect(
      within(card).getByText(
        "The order was canceled before this payment arrived.",
      ),
    ).toBeVisible();
    expect(within(card).queryByText("Somewhere else.")).toBeNull();
    expect(
      within(card).getByRole("link", { name: "View order" }),
    ).toHaveAttribute("href", "/admin/orders/order-1?location=loc-maple");
  });

  it("shows the server's worked example, as sent", async () => {
    show();
    const card = await screen.findByRole("region", {
      name: "Fees on a $40 order",
    });
    expect(card).toHaveTextContent("Guest pays$45.49");
    expect(card).toHaveTextContent("Credit card surcharge$1.20");
    expect(card).toHaveTextContent("Card processing (estimated)$1.62");
    expect(card).toHaveTextContent("You keep$42.68");
  });

  it("leaves the example out when the server has none for this location's fees", async () => {
    feePayer = "CUSTOMER_PLATFORM_FEE";
    show();
    await screen.findByRole("region", { name: "Payouts" });
    await screen.findByText("$186.40 payment flagged");
    expect(
      screen.queryByRole("heading", { name: /Fees on a \$40 order/ }),
    ).toBeNull();
  });
});

describe("an account that is not ready", () => {
  it.each([
    ["NOT_STARTED", "Set up card payments"],
    ["ONBOARDING", "Finish Stripe setup"],
    ["DISCONNECTED", "Stripe account disconnected"],
  ] as const)(
    "%s says what to do next, and asks for no payouts",
    async (state, title) => {
      account = {
        state,
        ...(state === "DISCONNECTED"
          ? { accountId: "acct_1", disconnectedAt: "2026-12-20T18:00:00Z" }
          : {}),
      };
      show();
      expect(await screen.findByText(title)).toBeVisible();
      expect(screen.getByText(/can’t pay by card/)).toBeVisible();
      if (state === "DISCONNECTED")
        expect(
          screen.getByText(/Disconnected on December 20, 2026/),
        ).toBeVisible();
      // Refunds from before still show.
      expect(
        await screen.findByRole("region", { name: "Recent refunds" }),
      ).toBeVisible();
      expect(called).not.toContain("overview");
      expect(called).not.toContain("payouts");
      expect(screen.queryByRole("region", { name: "Payouts" })).toBeNull();
    },
  );

  it("restricted lists what Stripe still needs, and still shows the money", async () => {
    account = {
      state: "RESTRICTED",
      accountId: "acct_1",
      chargesEnabled: true,
      payoutsEnabled: false,
      requirementsDue: ["external_account", "individual.dob.day"],
    };
    show();
    expect(await screen.findByText("Stripe needs more details")).toBeVisible();
    expect(screen.getByText("Bank account for payouts")).toBeVisible();
    expect(screen.getByText("Your date of birth")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Update details in Stripe" }),
    ).toBeVisible();
    expect(
      await screen.findByRole("region", { name: "Payouts" }),
    ).toBeVisible();
    expect(
      within(screen.getByRole("region", { name: "Action needed" })).getByText(
        "Update Stripe details",
      ),
    ).toBeVisible();
  });

  it("says when cards work but payouts are paused", async () => {
    account = { ...account, payoutsEnabled: false };
    show();
    expect(await screen.findByText("Stripe paused your payouts")).toBeVisible();
    expect(screen.getByText("Payouts paused")).toBeVisible();
  });
});

describe("a manager", () => {
  beforeEach(() => {
    signedIn.profile = {
      id: "m",
      roles: ["MANAGER"],
      managedLocationIds: ["loc-maple"],
    };
  });

  it("sees refunds and flagged payments, and asks for nothing of the owner's", async () => {
    show();
    expect(
      await screen.findByRole("region", { name: "Recent refunds" }),
    ).toBeVisible();
    expect(await screen.findByText("$186.40 payment flagged")).toBeVisible();

    expect(called.filter((name) => !name.startsWith("refunds"))).toEqual([]);
    expect(screen.queryByRole("region", { name: "Payouts" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Stripe/ })).toBeNull();
  });

  it("is told a payout's page is the owner's", async () => {
    render(
      <Providers>
        <PayoutPage />
      </Providers>,
    );
    expect(
      await screen.findByText("Only owners can see payouts"),
    ).toBeVisible();
  });
});

describe("an operator inside the restaurant", () => {
  beforeEach(() => {
    signedIn.profile = {
      id: "operator-access",
      roles: ["OWNER"],
      operator: "ADMIN",
    } as ProfileResponse;
  });

  it("sees the payment account and the payouts, as the backend lets them", async () => {
    show();
    expect(
      await screen.findByRole("region", { name: "Payouts" }),
    ).toBeVisible();
    expect(called).toEqual(
      expect.arrayContaining(["account", "overview", "payouts"]),
    );
  });

  it("is not shown an error for what is the restaurant's own people's", async () => {
    show();
    expect(
      await screen.findByText(
        "Only restaurant staff can see flagged payments.",
      ),
    ).toBeVisible();
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
  });

  it("opens a payout's page", async () => {
    render(
      <Providers>
        <PayoutPage />
      </Providers>,
    );
    expect(
      await screen.findByRole("heading", { name: "Payout of $2,418.60" }),
    ).toBeVisible();
    expect(screen.queryByText("Only owners can see payouts")).toBeNull();
  });
});

describe("a payout's page", () => {
  const showPayout = () =>
    render(
      <Providers>
        <PayoutPage />
      </Providers>,
    );

  it("says when it arrives, in which bank and what adds up to it", async () => {
    showPayout();
    expect(
      await screen.findByRole("heading", { name: "Payout of $2,418.60" }),
    ).toBeVisible();
    expect(screen.getByText(/Expected Thursday, December 24/)).toBeVisible();
    const sum = screen.getByRole("region", { name: "Summary" });
    expect(sum).toHaveTextContent("BankExample Bank ending 6789");
    expect(sum).toHaveTextContent("Card payments71");
    expect(sum).toHaveTextContent("Card sales$2,510.20");
    expect(sum).toHaveTextContent("Fees-$71.60");
    expect(sum).toHaveTextContent("Refunds-$20.00");
    expect(sum).toHaveTextContent("Net payout$2,418.60");
    // The server sent no "other" part, so there is no such row.
    expect(sum).not.toHaveTextContent("Other");

    const inside = screen.getByRole("region", { name: "Transactions" });
    const rows = within(inside).getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("Card paymentA-101");
    expect(rows[0]).toHaveTextContent("$46.20-$1.64");
    expect(within(rows[0]).getByRole("link")).toHaveAttribute(
      "href",
      "/admin/orders/order-1?location=loc-maple",
    );
    expect(rows[1]).toHaveTextContent("FeeNone");
  });

  it("says why a failed one failed, and when the bank is not known", async () => {
    payouts = [
      payout("po_1", "FAILED", {
        failureReason: "The bank account is closed.",
        bank: undefined,
      }),
    ];
    showPayout();
    expect(await screen.findByText("Payout rejected by bank")).toBeVisible();
    expect(screen.getByText("The bank account is closed.")).toBeVisible();
    expect(screen.getByText("Not available")).toBeVisible();
    expect(screen.getByText(/Rejected by bank/)).toBeVisible();
  });
});
