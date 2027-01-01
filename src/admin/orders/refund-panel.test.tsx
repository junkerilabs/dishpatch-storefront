import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderResponse, RefundResponse } from "@/api/generated/model";
import { NotSent, setOperatorWindow } from "@/api/http";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { RefundPanel } from "./refund-panel";

let who = "me";
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => ({ status: "signedIn", profile: { id: who } }),
}));

const order: OrderResponse = {
  id: "o1",
  orderNumber: "1040",
  payment: "PAID",
  totals: { currency: "USD", total: "71.77" },
  lines: [
    {
      lineId: "momo",
      quantity: 2,
      itemName: "Example momo",
      lineTotal: "25.00",
    },
    {
      lineId: "jhol",
      quantity: 3,
      refundedQuantity: 1,
      itemName: "Example jhol",
      lineTotal: "37.50",
    },
    {
      lineId: "thali",
      quantity: 1,
      refundedQuantity: 1,
      itemName: "Example thali",
      lineTotal: "15.50",
    },
  ],
};

type Sent = { body: Record<string, unknown>; key: string | null };
let quotes: Record<string, unknown>[];
let sent: Sent[];
let made: RefundResponse[];
let quote: (body: Record<string, unknown>) => Response;
let refund: (sent: Sent) => Response | Promise<Response>;
let refreshed: number;
beforeEach(() => {
  sessionStorage.clear();
  who = "me";
  quotes = [];
  sent = [];
  made = [];
  refreshed = 0;
  quote = (body) =>
    HttpResponse.json({
      currency: "USD",
      amount: body.kind === "ITEMS" ? "13.50" : (body.amount ?? "58.27"),
      ...(body.kind === "ITEMS"
        ? { itemValue: "12.50", taxShare: "1.00", discountShare: "0.00" }
        : {}),
      needsOwner: false,
      paidBackInFull: body.kind === "FULL",
    });
  refund = ({ body }) => {
    const one: RefundResponse = {
      id: `r${made.length + 1}`,
      kind: body.kind as RefundResponse["kind"],
      amount: "13.50",
      currency: "USD",
      status: "PENDING",
      reason: body.reason as string,
      requestedAt: "2026-07-01T17:00:00Z",
    };
    made.push(one);
    return HttpResponse.json(one, { status: 202 });
  };
  server.use(
    http.get("*/api/v1/orders/o1/refunds", () =>
      HttpResponse.json({
        currency: "USD",
        total: "71.77",
        refunded: "13.50",
        pending: "0.00",
        remaining: "58.27",
        refunds: [
          {
            id: "r0",
            kind: "AMOUNT",
            amount: "13.50",
            currency: "USD",
            status: "SUCCEEDED",
            reason: "Order arrived late",
            requestedAt: "2026-07-01T16:00:00Z",
          },
          ...made,
        ],
      }),
    ),
    http.post("*/api/v1/orders/o1/refunds/quote", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      quotes.push(body);
      return quote(body);
    }),
    http.post("*/api/v1/orders/o1/refunds", async ({ request }) => {
      const one = {
        body: (await request.json()) as Record<string, unknown>,
        key: request.headers.get("Idempotency-Key"),
      };
      sent.push(one);
      return refund(one);
    }),
  );
});

function show(over: Partial<OrderResponse> = {}, timeZone?: string | null) {
  render(
    <Providers>
      <RefundPanel
        order={{ ...order, ...over }}
        timeZone={timeZone}
        onRefunded={() => {
          refreshed += 1;
        }}
      />
    </Providers>,
  );
  return userEvent.setup();
}
const start = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(await screen.findByRole("button", { name: "Refund this order" }));
const kind = (name: string) =>
  within(screen.getByRole("group", { name: "How much to refund" })).getByRole(
    "button",
    { name },
  );

describe("the refund panel", () => {
  it("lists earlier refunds and what is left to refund", async () => {
    show();
    const earlier = await screen.findByRole("list", {
      name: "Earlier refunds",
    });
    expect(earlier).toHaveTextContent("$13.50");
    expect(earlier).toHaveTextContent("Refunded");
    expect(earlier).toHaveTextContent("Reason: Order arrived late");
    expect(screen.getByText("Left to refund")).toBeVisible();
    expect(screen.getByText("$58.27")).toBeVisible();
  });

  it("refunds all that is left for the server's amount, with a reason", async () => {
    const user = await (async () => {
      const u = show();
      await start(u);
      return u;
    })();
    expect(kind("All that is left")).toHaveAttribute("aria-pressed", "true");
    const pay = await screen.findByRole("button", { name: "Refund $58.27" });
    expect(screen.getByText("This pays the order back in full.")).toBeVisible();
    expect(quotes.at(-1)).toEqual({ kind: "FULL" });
    await user.selectOptions(screen.getByLabelText("Reason"), "Wrong item");
    await user.type(
      screen.getByLabelText("Note for your records (optional)"),
      "sent pork",
    );
    await user.click(pay);
    expect(
      await screen.findByText(/is on its way to the guest's card/),
    ).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toEqual({
      kind: "FULL",
      reason: "Wrong item: sent pork",
    });
    expect(sent[0].key).toMatch(/^[0-9a-f-]{36}$/);
    await waitFor(() => expect(refreshed).toBe(1));
    // The form is put away, and the new refund is in the list as pending.
    expect(screen.queryByRole("form", { name: "Refund" })).toBeNull();
    expect(
      await screen.findByText(/Waiting for the payment provider/),
    ).toBeVisible();
  });

  it("offers each item its quantity less what was refunded, and never one refunded in full", async () => {
    const user = show();
    await start(user);
    await user.click(kind("Chosen items"));
    expect(screen.getByText("Choose the items to refund.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Refund" })).toBeDisabled();
    expect(
      screen.getByRole("checkbox", { name: /Example thali/ }),
    ).toBeDisabled();
    expect(screen.getByText("Already refunded")).toBeVisible();
    expect(screen.getByText("1 already refunded, 2 left")).toBeVisible();

    await user.click(screen.getByRole("checkbox", { name: /Example jhol/ }));
    // Two are left of three, so two are offered, and no more.
    const many = screen.getByLabelText(/How many of Example jhol/);
    expect(within(many).getAllByRole("option")).toHaveLength(2);
    await user.selectOptions(many, "1");
    expect(await screen.findByTestId("refund-amount")).toHaveTextContent(
      "$13.50",
    );
    expect(screen.getByText("Tax on that")).toBeVisible();
    expect(quotes.at(-1)).toEqual({
      kind: "ITEMS",
      items: [{ lineId: "jhol", units: 1 }],
    });
    await user.click(screen.getByRole("button", { name: "Refund $13.50" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body).toMatchObject({
      kind: "ITEMS",
      items: [{ lineId: "jhol", units: 1 }],
    });
  });

  it("refunds another amount, and says when it is more than is left", async () => {
    quote = (body) =>
      body.amount === "99.00"
        ? HttpResponse.json(
            { code: "REFUND_EXCEEDS_REMAINING" },
            { status: 422 },
          )
        : HttpResponse.json({ currency: "USD", amount: body.amount });
    const user = show();
    await start(user);
    await user.click(kind("Another amount"));
    const field = screen.getByLabelText("Amount (USD)");
    await user.type(field, "5.123");
    expect(
      screen.getByText(
        "Enter an amount above zero, with at most two decimals.",
      ),
    ).toBeVisible();
    await user.clear(field);
    await user.type(field, "99");
    expect(
      await screen.findByText(
        "That is more than is left to refund on this order.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Refund" })).toBeDisabled();
    await user.clear(field);
    await user.type(field, "5");
    await user.click(
      await screen.findByRole("button", { name: "Refund $5.00" }),
    );
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body).toMatchObject({ kind: "AMOUNT", amount: "5.00" });
  });

  it("makes one refund for a double tap", async () => {
    let release: () => void = () => {};
    const held = new Promise<void>((done) => {
      release = done;
    });
    const answer = refund;
    refund = async (one) => {
      await held;
      return answer(one);
    };
    const user = show();
    await start(user);
    const pay = await screen.findByRole("button", { name: "Refund $58.27" });
    await user.dblClick(pay);
    await user.click(pay);
    release();
    expect(await screen.findByText(/is on its way/)).toBeVisible();
    expect(sent).toHaveLength(1);
  });

  it("holds a refund whose answer never came, and sends only that same one again", async () => {
    const answer = refund;
    refund = () => HttpResponse.error();
    const user = show();
    await start(user);
    await user.type(
      screen.getByLabelText("Note for your records (optional)"),
      "first try",
    );
    await user.click(
      await screen.findByRole("button", { name: "Refund $58.27" }),
    );
    expect(
      await screen.findByText("A refund may not have gone through"),
    ).toBeVisible();
    expect(screen.getByText(/The refund of \$58\.27 was sent/)).toBeVisible();
    // Nothing about it can be changed, and no other refund can be started.
    expect(screen.queryByRole("form", { name: "Refund" })).toBeNull();
    expect(screen.queryByLabelText("Reason")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Refund this order" }),
    ).toBeNull();

    refund = answer;
    await user.click(
      screen.getByRole("button", { name: "Send the same refund again" }),
    );
    expect(await screen.findByText(/is on its way/)).toBeVisible();
    expect(sent).toHaveLength(2);
    expect(sent[1].key).toBe(sent[0].key);
    expect(sent[1].body).toEqual(sent[0].body);
    expect(sessionStorage.getItem("dp-refund-in-doubt:o1:me")).toBeNull();

    // The same refund asked for afresh is a new one.
    await start(user);
    await user.click(
      await screen.findByRole("button", { name: "Refund $58.27" }),
    );
    await waitFor(() => expect(sent).toHaveLength(3));
    expect(sent[2].key).not.toBe(sent[0].key);
  });

  it("still holds it after the page is opened again", async () => {
    sessionStorage.setItem(
      "dp-refund-in-doubt:o1:me",
      JSON.stringify({
        request: { kind: "AMOUNT", amount: "5.00", reason: "Other" },
        key: "3f0c1a52-7b0e-4c1e-9a55-0d2f6f1b2c33",
        sum: "$5.00",
        firstSentAt: Date.now() - 5000,
        at: Date.now() - 5000,
        by: "me",
      }),
    );
    const user = show();
    expect(
      await screen.findByText(/The refund of \$5\.00 was sent/),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Refund this order" }),
    ).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Send the same refund again" }),
    );
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].key).toBe("3f0c1a52-7b0e-4c1e-9a55-0d2f6f1b2c33");
    expect(sent[0].body).toEqual({
      kind: "AMOUNT",
      amount: "5.00",
      reason: "Other",
    });
  });

  it("is written down before it is sent, and kept when the answer proves nothing", async () => {
    let stored: string | null = null;
    refund = () => {
      stored = sessionStorage.getItem("dp-refund-in-doubt:o1:me");
      return HttpResponse.json({ code: "RATE_LIMITED" }, { status: 429 });
    };
    const user = show();
    await start(user);
    await user.click(
      await screen.findByRole("button", { name: "Refund $58.27" }),
    );
    expect(
      await screen.findByText("A refund may not have gone through"),
    ).toBeVisible();
    expect(JSON.parse(stored ?? "{}").key).toBe(sent[0].key);
    expect(screen.getByText(/The last try: Too many attempts/)).toBeVisible();
    // The same again: still held, with the same key.
    await user.click(
      screen.getByRole("button", { name: "Send the same refund again" }),
    );
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1].key).toBe(sent[0].key);
    expect(
      screen.getByText("A refund may not have gone through"),
    ).toBeVisible();
    expect(sessionStorage.getItem("dp-refund-in-doubt:o1:me")).not.toBeNull();
  });

  it("cannot be put aside right after a try, only once time has passed and the list is read afresh", async () => {
    refund = () => HttpResponse.error();
    const user = show();
    await start(user);
    await user.click(
      await screen.findByRole("button", { name: "Refund $58.27" }),
    );
    await screen.findByText("A refund may not have gone through");
    await new Promise((done) => setTimeout(done, 150));
    expect(screen.queryByRole("button", { name: "Put it aside" })).toBeNull();
  });

  it("can be put aside a minute after the last try, with the list read afresh", async () => {
    sessionStorage.setItem(
      "dp-refund-in-doubt:o1:me",
      JSON.stringify({
        request: { kind: "FULL", reason: "Other" },
        key: "3f0c1a52-7b0e-4c1e-9a55-0d2f6f1b2c33",
        sum: "$58.27",
        firstSentAt: Date.now() - 61_000,
        at: Date.now() - 61_000,
        by: "me",
      }),
    );
    const user = show();
    await user.click(
      await screen.findByRole("button", { name: "Put it aside" }),
    );
    expect(
      await screen.findByRole("button", { name: "Refund this order" }),
    ).toBeVisible();
    expect(sessionStorage.getItem("dp-refund-in-doubt:o1:me")).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it("never sends a held refund again once it is a day old, and keeps it held until it is put aside", async () => {
    sessionStorage.setItem(
      "dp-refund-in-doubt:o1:me",
      JSON.stringify({
        request: { kind: "FULL", reason: "Other" },
        key: "3f0c1a52-7b0e-4c1e-9a55-0d2f6f1b2c33",
        sum: "$58.27",
        firstSentAt: Date.now() - 25 * 3600_000,
        at: Date.now() - 61_000,
        by: "me",
      }),
    );
    const user = show();
    expect(
      await screen.findByText(/cannot be sent again safely/),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Send the same refund again" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Refund this order" }),
    ).toBeNull();
    await user.click(
      await screen.findByRole("button", { name: "Put it aside" }),
    );
    expect(
      await screen.findByRole("button", { name: "Refund this order" }),
    ).toBeVisible();
    expect(sent).toHaveLength(0);
  });

  it("refuses the resend itself when the day runs out with the page left open", async () => {
    refund = () => HttpResponse.error();
    const user = show();
    await start(user);
    await user.click(
      await screen.findByRole("button", { name: "Refund $58.27" }),
    );
    await screen.findByText("A refund may not have gone through");
    const saved = JSON.parse(
      sessionStorage.getItem("dp-refund-in-doubt:o1:me") ?? "{}",
    );
    const later = vi
      .spyOn(Date, "now")
      .mockReturnValue(saved.firstSentAt + 25 * 3600_000);
    await user.click(
      screen.getByRole("button", { name: "Send the same refund again" }),
    );
    later.mockRestore();
    await new Promise((done) => setTimeout(done, 50));
    expect(sent).toHaveLength(1);
    expect(sessionStorage.getItem("dp-refund-in-doubt:o1:me")).not.toBeNull();
  });

  it("waits out someone else's recent try even when this person's own is old", async () => {
    const record = (by: string, at: number) =>
      JSON.stringify({
        request: { kind: "FULL", reason: "Other" },
        key: `key-of-${by}`,
        sum: "$58.27",
        firstSentAt: at,
        at,
        by,
      });
    sessionStorage.setItem(
      "dp-refund-in-doubt:o1:me",
      record("me", Date.now() - 10 * 60_000),
    );
    sessionStorage.setItem(
      "dp-refund-in-doubt:o1:someone-else",
      record("someone-else", Date.now() - 2000),
    );
    show();
    expect(
      await screen.findByText("Check the refunds above first"),
    ).toBeVisible();
    await screen.findByRole("list", { name: "Earlier refunds" });
    await new Promise((done) => setTimeout(done, 150));
    expect(
      screen.queryByRole("button", { name: "I have checked the list" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Send|Put it aside/ }),
    ).toBeNull();
  });

  it("holds everything while someone else's refund is in doubt, until the list is read and checked", async () => {
    const theirs = (at: number) =>
      JSON.stringify({
        request: { kind: "FULL", reason: "Other" },
        key: "3f0c1a52-7b0e-4c1e-9a55-0d2f6f1b2c33",
        sum: "$58.27",
        firstSentAt: at,
        at,
        by: "someone-else",
      });
    sessionStorage.setItem(
      "dp-refund-in-doubt:o1:someone-else",
      theirs(Date.now() - 5000),
    );
    const first = render(
      <Providers>
        <RefundPanel order={order} onRefunded={() => {}} />
      </Providers>,
    );
    expect(
      await screen.findByText("Check the refunds above first"),
    ).toBeVisible();
    // Neither theirs to send again, nor a new one, nor a way past yet.
    await screen.findByRole("list", { name: "Earlier refunds" });
    expect(screen.queryByRole("button", { name: /Refund|Send/ })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "I have checked the list" }),
    ).toBeNull();
    first.unmount();

    // A minute after their last try.
    sessionStorage.setItem(
      "dp-refund-in-doubt:o1:someone-else",
      theirs(Date.now() - 61_000),
    );
    const user = show();
    await user.click(
      await screen.findByRole("button", { name: "I have checked the list" }),
    );
    await start(user);
    await user.click(
      await screen.findByRole("button", { name: "Refund $58.27" }),
    );
    await waitFor(() => expect(sent).toHaveLength(1));
    // A new refund with its own key, and theirs is still written down.
    expect(sent[0].key).not.toBe("3f0c1a52-7b0e-4c1e-9a55-0d2f6f1b2c33");
    expect(
      sessionStorage.getItem("dp-refund-in-doubt:o1:someone-else"),
    ).not.toBeNull();
  });

  it("tells a manager before trying when the refund needs an owner", async () => {
    quote = () =>
      HttpResponse.json({ currency: "USD", amount: "58.27", needsOwner: true });
    const user = show();
    await start(user);
    expect(await screen.findByText("This refund needs an owner")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Refund $58.27" }),
    ).toBeDisabled();
    expect(sent).toHaveLength(0);
  });

  it("says why when the backend refuses the refund itself", async () => {
    refund = () =>
      HttpResponse.json({ code: "REFUND_NEEDS_OWNER" }, { status: 403 });
    const user = show();
    await start(user);
    await user.click(
      await screen.findByRole("button", { name: "Refund $58.27" }),
    );
    expect(await screen.findByText("The refund was not made")).toBeVisible();
    expect(screen.getByText(/Ask an owner to make it/)).toBeVisible();
  });

  it("says when a refund failed, with the reason", async () => {
    made = [
      {
        id: "rf",
        kind: "FULL",
        amount: "58.27",
        currency: "USD",
        status: "FAILED",
        failureReason: "The card was closed",
        requestedAt: "2026-07-01T16:30:00Z",
      },
    ];
    show();
    expect(
      await screen.findByText("It failed: The card was closed"),
    ).toBeVisible();
    expect(screen.getByText("Failed")).toBeVisible();
  });

  it("tells how to give cash back by hand, and asks the backend nothing", async () => {
    show({ payment: "PAID", paymentMethod: "CASH_ON_DELIVERY" });
    expect(screen.getByText(/Give the\s+money back by hand/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /Refund/ })).toBeNull();
  });

  it("gives nothing back while no cash was taken", () => {
    show({ payment: "CASH_DUE" });
    expect(screen.getByText(/there is nothing to give back/)).toBeVisible();
    expect(screen.queryByText(/back by hand/)).toBeNull();
  });

  it.each([
    ["CASH_ON_PICKUP", "CASH_DUE"],
    ["CASH_ON_PICKUP", "PAID"],
    ["CASH_ON_DELIVERY", "CASH_DUE"],
    ["CASH_ON_DELIVERY", "PAID"],
  ] as const)(
    "offers no card refund on an order paid by %s that reads %s",
    async (paymentMethod, payment) => {
      let asked = 0;
      server.events.on("request:start", ({ request }) => {
        if (request.url.includes("/refunds")) asked += 1;
      });
      show({ paymentMethod, payment });
      expect(
        screen.getByText(
          payment === "PAID"
            ? /Give the\s+money back by hand/
            : /there is nothing to give back/,
        ),
      ).toBeVisible();
      expect(screen.queryByRole("button", { name: /Refund/ })).toBeNull();
      expect(screen.queryByText(/goes back to the card/)).toBeNull();
      await new Promise((done) => setTimeout(done, 50));
      expect(asked).toBe(0);
      server.events.removeAllListeners();
    },
  );

  it("says where an order paid elsewhere is refunded, and offers no refund here", () => {
    show({ paymentMethod: "ELSEWHERE", channel: "DOORDASH", payment: "PAID" });
    expect(screen.getByText(/This order was paid on DoorDash/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /Refund/ })).toBeNull();
    expect(screen.queryByText(/goes back to the card/)).toBeNull();
  });

  it("still offers a card refund on a paid card order that says how it was paid", async () => {
    show({ paymentMethod: "ONLINE" });
    expect(
      await screen.findByRole("button", { name: "Refund this order" }),
    ).toBeVisible();
    expect(screen.getByText(/goes back to the card/)).toBeVisible();
  });

  it("shows what went back at the till, and offers no refund here", async () => {
    show({
      paymentMethod: "CASH_AT_TILL" as never,
      payment: "PARTIALLY_REFUNDED",
    });
    expect(screen.getByText(/gives the cash back at the\s+till/)).toBeVisible();
    expect(await screen.findByText("Paid in cash at the till")).toBeVisible();
    expect(screen.getByText("Reason: Order arrived late")).toBeVisible();
    expect(screen.getByText("$58.27")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Refund/ })).toBeNull();
    expect(screen.queryByText(/goes back to the card|Paid by card/)).toBeNull();
  });

  it("offers no refund for a way of paying it does not know", () => {
    show({ paymentMethod: "A_WAY_ADDED_LATER" as never });
    expect(screen.queryByText(/Refund|card/)).toBeNull();
  });

  it("has nothing to refund once the order is paid back in full", async () => {
    server.use(
      http.get("*/api/v1/orders/o1/refunds", () =>
        HttpResponse.json({
          currency: "USD",
          total: "71.77",
          refunded: "71.77",
          remaining: "0.00",
          refunds: [],
        }),
      ),
    );
    show({ payment: "REFUNDED" });
    expect(
      await screen.findByText(/This order is refunded in full/),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: /Refund/ })).toBeNull();
  });

  it("shows nothing for an order nobody has paid", () => {
    show({ payment: "AWAITING_CARD_PAYMENT" });
    expect(screen.queryByText(/Refund/)).toBeNull();
  });
});

describe("when a refund was asked for", () => {
  it("is on the restaurant's clock, whatever the device uses", async () => {
    // 16:00 UTC is 9:45 in the evening in Kathmandu, a zone no test machine
    // is set to.
    show({}, "Asia/Kathmandu");
    expect(await screen.findByText(/Jul 1, 2026, 9:45 PM/)).toBeVisible();
  });

  it("is left out until the restaurant's zone is known", async () => {
    show({}, null);
    expect((await screen.findAllByRole("listitem")).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Jul 1, 2026/)).not.toBeInTheDocument();
  });
});

// Last in the file: from here on this window is an operator's (DS-106).
describe("an operator's refund", () => {
  let closes = false;
  beforeEach(() => {
    closes = false;
    setOperatorWindow({
      token: () => "operator-1",
      // The operator closes the code and reason question.
      before: async (method, url) => {
        if (closes && method === "POST" && url.endsWith("/refunds"))
          throw new NotSent();
        return {};
      },
      refused: async () => undefined,
      ended: () => {},
    });
  });

  it("holds nothing when the question is closed on a new refund", async () => {
    closes = true;
    const user = show();
    await start(user);
    await user.click(
      await screen.findByRole("button", { name: "Refund $58.27" }),
    );
    expect(await screen.findByText("The refund was not made")).toBeVisible();
    expect(
      screen.getByText(
        "Nothing was changed. This change needs a code and a reason.",
      ),
    ).toBeVisible();
    expect(sent).toEqual([]);
    expect(sessionStorage.getItem("dp-refund-in-doubt:o1:me")).toBeNull();
    expect(screen.queryByText("A refund may not have gone through")).toBeNull();
  });

  it("keeps a refund in doubt, under its own key, when the question is closed on sending it again", async () => {
    const answer = refund;
    refund = () => HttpResponse.error();
    const user = show();
    await start(user);
    await user.click(
      await screen.findByRole("button", { name: "Refund $58.27" }),
    );
    expect(
      await screen.findByText("A refund may not have gone through"),
    ).toBeVisible();
    const held = sessionStorage.getItem("dp-refund-in-doubt:o1:me");
    expect(held).toContain(sent[0].key);

    // The first try may have reached the backend. Closing the question on
    // the second proves nothing about it.
    closes = true;
    await user.click(
      screen.getByRole("button", { name: "Send the same refund again" }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Send the same refund again" }),
      ).not.toHaveAttribute("aria-busy"),
    );
    expect(sent).toHaveLength(1);
    expect(sessionStorage.getItem("dp-refund-in-doubt:o1:me")).toBe(held);
    expect(
      screen.getByText("A refund may not have gone through"),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Refund this order" }),
    ).toBeNull();

    // Sent again and answered, it is the same refund.
    closes = false;
    refund = answer;
    await user.click(
      screen.getByRole("button", { name: "Send the same refund again" }),
    );
    expect(await screen.findByText(/is on its way/)).toBeVisible();
    expect(sent[1].key).toBe(sent[0].key);
    expect(sessionStorage.getItem("dp-refund-in-doubt:o1:me")).toBeNull();
  });
});
