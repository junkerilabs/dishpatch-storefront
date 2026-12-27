import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProfileResponse } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { FlaggedPage } from "./flagged-page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/payments/flagged",
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams("location=loc-maple"),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
const signedIn = {
  status: "signedIn",
  profile: {
    id: "m",
    roles: ["MANAGER"],
    managedLocationIds: ["loc-maple"],
  } as ProfileResponse,
};
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => signedIn,
}));

const flag = (paymentId: string, more: object = {}) => ({
  paymentId,
  orderId: `order-${paymentId}`,
  locationId: "loc-maple",
  amount: "186.40",
  currency: "USD",
  flagReason: "The order was cancelled before this payment arrived.",
  flaggedAt: "2026-12-22T18:02:00Z",
  ageSeconds: 5400,
  ...more,
});
let open: ReturnType<typeof flag>[];
let sent: { id: string; body: unknown }[];
let resolveAnswer: (id: string) => Response | undefined;

beforeEach(() => {
  signedIn.profile = {
    id: "m",
    roles: ["MANAGER"],
    managedLocationIds: ["loc-maple"],
  } as ProfileResponse;
  open = [
    flag("p1"),
    flag("p2", { amount: "31.20", flagReason: "FEE_NOT_REPORTED" }),
    flag("p3", { locationId: "loc-other", amount: "9.00" }),
  ];
  sent = [];
  resolveAnswer = () => undefined;
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [
          {
            id: "loc-maple",
            name: "Maple Avenue",
            timeZone: "America/Chicago",
          },
          { id: "loc-other", name: "Other", timeZone: "America/Chicago" },
        ],
        page: { size: 100, number: 0, totalElements: 2, totalPages: 1 },
      }),
    ),
    http.get("*/api/v1/payments/flagged", () =>
      HttpResponse.json({
        content: open,
        page: {
          size: 100,
          number: 0,
          totalElements: open.length,
          totalPages: 1,
        },
      }),
    ),
    http.post(
      "*/api/v1/payments/:id/flag-resolution",
      async ({ params, request }) => {
        const id = String(params.id);
        sent.push({ id, body: await request.json() });
        const other = resolveAnswer(id);
        if (other) return other;
        const [gone] = open.filter((one) => one.paymentId === id);
        open = open.filter((one) => one.paymentId !== id);
        return HttpResponse.json(gone);
      },
    ),
  );
});

const show = () =>
  render(
    <Providers>
      <FlaggedPage />
    </Providers>,
  );
const flags = () =>
  within(screen.getByRole("list", { name: "Flagged payments" })).getAllByRole(
    "listitem",
  );
const problem = (status: number, code: string) =>
  HttpResponse.json(
    { status, code, title: code },
    { status, headers: { "content-type": "application/problem+json" } },
  );

describe("the flagged payments of a location", () => {
  it("says why each was flagged, since when, and links to its order", async () => {
    show();
    await screen.findByText("A payment of $186.40 was flagged");
    const [first, second] = flags();
    expect(flags()).toHaveLength(2);
    expect(first).toHaveTextContent(
      "The order was cancelled before this payment arrived.",
    );
    expect(first).toHaveTextContent("Dec 22, 2026, 12:02 PM · Waiting 1 hour");
    expect(
      within(first).getByRole("link", { name: "Open the order" }),
    ).toHaveAttribute("href", "/admin/orders/order-p1?location=loc-maple");
    // A bare code is put in words.
    expect(second).toHaveTextContent("Fee not reported.");
    // The other location's flag is not this screen's.
    expect(screen.queryByText(/\$9\.00/)).not.toBeInTheDocument();
  });

  it("says that a note moves no money", async () => {
    show();
    expect(
      await screen.findByText("Writing a note moves no money"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/does not\s+refund or release/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /refund|release/i }),
    ).not.toBeInTheDocument();
  });

  it("clears a flag with a note of what was done", async () => {
    const user = userEvent.setup();
    show();
    await screen.findByText("A payment of $186.40 was flagged");
    await user.click(
      screen.getByRole("button", {
        name: "Write down what was done about the payment of $186.40",
      }),
    );
    await user.type(
      screen.getByLabelText("What was done"),
      "  Refunded the guest from the order  ",
    );
    await user.click(
      screen.getByRole("button", { name: "Save the note and clear the flag" }),
    );
    expect(await screen.findByText("Noted")).toBeInTheDocument();
    expect(
      screen.getByText(
        "The flag on the payment of $186.40 is cleared and your note is kept with it.",
      ),
    ).toBeInTheDocument();
    expect(sent).toEqual([
      { id: "p1", body: { resolution: "Refunded the guest from the order" } },
    ]);
    await vi.waitFor(() => expect(flags()).toHaveLength(1));
  });

  it("does not clear a flag without a note", async () => {
    const user = userEvent.setup();
    show();
    await screen.findByText("A payment of $186.40 was flagged");
    await user.click(
      screen.getAllByRole("button", { name: /Write down what was done/ })[0],
    );
    await user.type(screen.getByLabelText("What was done"), "   ");
    await user.click(
      screen.getByRole("button", { name: "Save the note and clear the flag" }),
    );
    expect(
      screen.getByText("Write what was done about this payment."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("What was done")).toBeInvalid();
    expect(sent).toEqual([]);
  });

  it("keeps the note when the server does not take it", async () => {
    resolveAnswer = () => problem(500, "INTERNAL_ERROR");
    const user = userEvent.setup();
    show();
    await screen.findByText("A payment of $186.40 was flagged");
    await user.click(
      screen.getAllByRole("button", { name: /Write down what was done/ })[0],
    );
    await user.type(
      screen.getByLabelText("What was done"),
      "Checked in Stripe",
    );
    await user.click(
      screen.getByRole("button", { name: "Save the note and clear the flag" }),
    );
    expect(
      await screen.findByText("The note was not saved"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("What was done")).toHaveValue(
      "Checked in Stripe",
    );
    expect(flags()).toHaveLength(2);
  });

  it("says so when someone else cleared the flag first", async () => {
    resolveAnswer = (id) => {
      open = open.filter((one) => one.paymentId !== id);
      return problem(404, "NOT_FOUND");
    };
    const user = userEvent.setup();
    show();
    await screen.findByText("A payment of $186.40 was flagged");
    await user.click(
      screen.getAllByRole("button", { name: /Write down what was done/ })[0],
    );
    await user.type(screen.getByLabelText("What was done"), "Refunded");
    await user.click(
      screen.getByRole("button", { name: "Save the note and clear the flag" }),
    );
    expect(
      await screen.findByText(
        "Someone else already cleared the flag on the payment of $186.40.",
      ),
    ).toBeInTheDocument();
    await vi.waitFor(() => expect(flags()).toHaveLength(1));
  });

  it("says when nothing is flagged", async () => {
    open = [];
    show();
    expect(
      await screen.findByText("No payment is flagged"),
    ).toBeInTheDocument();
  });

  it("says when the list could not be loaded", async () => {
    server.use(
      http.get("*/api/v1/payments/flagged", () =>
        problem(500, "INTERNAL_ERROR"),
      ),
    );
    show();
    expect(
      await screen.findByText("Flagged payments could not be loaded"),
    ).toBeInTheDocument();
  });

  it("is not for kitchen staff", async () => {
    signedIn.profile = { id: "s", roles: ["STAFF"] } as ProfileResponse;
    show();
    expect(
      await screen.findByText("Only a manager or an owner sees these"),
    ).toBeInTheDocument();
    expect(sent).toEqual([]);
  });
});
