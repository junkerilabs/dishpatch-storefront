import { render, screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import type { DisputeResponse } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { OrderDisputes } from "./order-disputes";

const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString();
const show = (disputes: DisputeResponse[] | Response) => {
  server.use(
    http.get("*/api/v1/orders/order-1/disputes", () =>
      disputes instanceof Response ? disputes : HttpResponse.json(disputes),
    ),
  );
  return render(
    <Providers>
      <OrderDisputes orderId="order-1" timeZone="America/Chicago" />
    </Providers>,
  );
};

describe("an order's disputes", () => {
  it("shows the amount, the reason, the state and the last day to answer", async () => {
    show([
      {
        id: "d1",
        amount: "186.40",
        currency: "USD",
        reason: "product_not_received",
        status: "NEEDS_RESPONSE",
        evidenceDueBy: "2099-01-02T03:00:00Z",
        openedAt: "2026-12-20T18:00:00Z",
      },
    ]);
    const card = await screen.findByRole("region", { name: "Dispute" });
    expect(card).toHaveTextContent("The guest’s bank disputes $186.40");
    expect(card).toHaveTextContent("The guest says the order never arrived");
    expect(within(card).getByText("Needs your answer")).toBeVisible();
    expect(card).toHaveTextContent(
      /Last day to answer: Thursday, January 1, 2099 · \d+ days left/,
    );
    expect(card).toHaveTextContent("Opened: Dec 20, 2026");
    const link = within(card).getByRole("link", {
      name: /Answer it in your Stripe Dashboard/,
    });
    expect(link).toHaveAttribute("href", "https://dashboard.stripe.com/");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("warns when the last day is near", async () => {
    show([
      {
        id: "d1",
        amount: "20.00",
        currency: "USD",
        reason: "duplicate",
        status: "NEEDS_RESPONSE",
        evidenceDueBy: inDays(1.5),
      },
    ]);
    const left = await screen.findByText(/1 day left/);
    expect(left.closest("div")).toHaveClass("text-badtx");
  });

  it("shows how a dispute ended, with no call to answer it", async () => {
    show([
      {
        id: "d1",
        amount: "24.75",
        currency: "USD",
        reason: "fraudulent",
        status: "LOST",
        outcome: "LOST",
        evidenceDueBy: "2026-11-30T00:00:00Z",
        openedAt: "2026-11-10T18:00:00Z",
        closedAt: "2026-12-10T18:00:00Z",
        feeReturned: "0.99",
      },
      {
        id: "d2",
        amount: "24.75",
        currency: "USD",
        reason: "general",
        status: "UNDER_REVIEW",
      },
    ]);
    const card = await screen.findByRole("region", { name: "Disputes" });
    expect(card).toHaveTextContent("Lost");
    expect(card).toHaveTextContent("Ended: Dec 10, 2026");
    expect(card).toHaveTextContent("Fee returned to you: $0.99");
    expect(card).toHaveTextContent("The bank is deciding");
    expect(card).not.toHaveTextContent("Last day to answer");
    expect(within(card).queryByRole("link")).not.toBeInTheDocument();
    expect(card).toHaveTextContent("A dispute is answered in Stripe, not here");
  });

  it("shows nothing for an order without a dispute", async () => {
    const { container } = show([]);
    await new Promise((done) => setTimeout(done, 50));
    expect(container).toBeEmptyDOMElement();
  });

  it("says when the disputes could not be loaded", async () => {
    show(
      HttpResponse.json(
        { status: 500, code: "INTERNAL_ERROR", title: "x" },
        {
          status: 500,
          headers: { "content-type": "application/problem+json" },
        },
      ),
    );
    expect(
      await screen.findByText("This order's disputes could not be loaded"),
    ).toBeInTheDocument();
  });
});
