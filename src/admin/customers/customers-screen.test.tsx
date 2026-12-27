import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { CustomersScreen } from "./customers-screen";

const address = { search: "" };
const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/customers",
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => ({ push, replace }),
}));
let roles = ["OWNER"];
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => ({
    status: "signedIn",
    profile: { id: "p", roles, managedLocationIds: ["loc"] },
  }),
}));

let asked: URLSearchParams[];
let calls: { what: string; body?: unknown }[];
let userStatus: string;
let refuseStatus: number | undefined;
const today = new Date().toISOString();
const G1 = "00000000-0000-4000-8000-000000000001";
const G2 = "00000000-0000-4000-8000-000000000002";
const guests = [
  {
    id: G1,
    userId: "u1",
    name: "Noor Aziz",
    email: "noor@example.com",
    phone: "(555) 010-0164",
    orders: 14,
    spent: "486.20",
    firstOrderAt: "2026-03-04T18:00:00Z",
    lastOrderAt: today,
    loyalty: { points: 310, tier: "Gold" },
  },
  {
    id: G2,
    name: "Sam Kim",
    email: "sam@example.com",
    orders: 2,
    spent: "51.30",
    firstOrderAt: "2025-11-02T18:00:00Z",
    lastOrderAt: "2025-12-12T18:00:00Z",
  },
];

beforeEach(() => {
  roles = ["OWNER"];
  address.search = "";
  push.mockClear();
  replace.mockClear();
  asked = [];
  calls = [];
  userStatus = "ACTIVE";
  refuseStatus = undefined;
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [{ id: "loc", name: "Downtown", timeZone: "America/Chicago" }],
      }),
    ),
    http.get("*/api/v1/admin/customers/export", ({ request }) => {
      calls.push({ what: `export ${new URL(request.url).search}` });
      return new HttpResponse("Name,Email\nNoor Aziz,noor@example.com\n", {
        headers: { "Content-Type": "text/csv" },
      });
    }),
    http.get("*/api/v1/admin/customers/:id", ({ params }) => {
      const customer = guests.find((guest) => guest.id === params.id);
      if (!customer) return HttpResponse.json({}, { status: 404 });
      const manager = roles[0] === "MANAGER";
      return HttpResponse.json({
        currency: "USD",
        averageOrder: "34.73",
        customer: manager
          ? { ...customer, email: "n***@example.com", phone: "***-0164" }
          : customer,
        ...(manager
          ? {}
          : { address: { line1: "22 Birch Lane", line2: "Unit 3" } }),
        favorites:
          customer.id === G1
            ? [
                { menuItemId: "m1", name: "Chicken momo", ordered: 9 },
                { menuItemId: "m2", name: "Dal bhat thali", ordered: 4 },
              ]
            : [],
        recentOrders:
          customer.id === G1
            ? [
                {
                  id: "o1",
                  orderNumber: "1038",
                  placedAt: "2025-12-16T18:00:00Z",
                  fulfillment: "DELIVERY",
                  status: "DELIVERED",
                  total: "71.77",
                  refunded: "5.00",
                  currency: "USD",
                },
              ]
            : [],
      });
    }),
    http.get("*/api/v1/admin/customers", ({ request }) => {
      const search = new URL(request.url).searchParams;
      asked.push(search);
      const manager = roles[0] === "MANAGER";
      const found = guests.filter((guest) =>
        guest.name
          .toLowerCase()
          .includes((search.get("search") ?? "").toLowerCase()),
      );
      return HttpResponse.json({
        currency: "USD",
        page: Number(search.get("page") ?? 0),
        size: 25,
        counts: {
          all: 2318,
          members: 1240,
          newThisMonth: 96,
          regulars: 412,
          notSeenLately: 530,
        },
        customers:
          search.get("segment") === "NEW_THIS_MONTH"
            ? []
            : manager
              ? found.map((guest) => ({
                  ...guest,
                  email: `${guest.email[0]}***@example.com`,
                }))
              : found,
      });
    }),
    http.get("*/api/v1/admin/users/:id", ({ params }) =>
      HttpResponse.json({ id: params.id, status: userStatus }),
    ),
    http.put("*/api/v1/admin/users/:id/status", async ({ request, params }) => {
      const body = (await request.json()) as { status: string };
      calls.push({ what: `status ${params.id}`, body });
      if (refuseStatus)
        return HttpResponse.json({ code: "X" }, { status: refuseStatus });
      userStatus = body.status;
      return HttpResponse.json({ id: params.id, status: userStatus });
    }),
  );
});

const show = () =>
  render(
    <Providers>
      <CustomersScreen />
    </Providers>,
  );
const row = async (name: string) =>
  (await screen.findByRole("link", { name })).closest("tr") as HTMLElement;

it("lists guests with orders, spend, last order, points and tier", async () => {
  show();
  const noor = await row("Noor Aziz");
  expect(
    await screen.findByText("2,318 guests have ordered from you"),
  ).toBeVisible();
  expect(within(noor).getByText("noor@example.com")).toBeVisible();
  expect(within(noor).getByText("14")).toBeVisible();
  expect(within(noor).getByText("$486.20")).toBeVisible();
  expect(within(noor).getByText("Today")).toBeVisible();
  expect(within(noor).getByText("310")).toBeVisible();
  expect(within(noor).getByText("Gold")).toBeVisible();
  // A guest who ordered without an account is in the list too.
  const sam = await row("Sam Kim");
  expect(within(sam).getByText("sam@example.com (no account)")).toBeVisible();
  expect(within(sam).getByText("Dec 12, 2025")).toBeVisible();
  expect(within(sam).getByText("Guest")).toBeVisible();
  expect(within(sam).getByText("—")).toBeVisible();
  expect(screen.getByText("Showing 1–2 of 2,318")).toBeVisible();
  // Latest order first unless asked otherwise.
  expect(asked[0]?.get("sort")).toBe("LAST_ORDER");
  expect(asked[0]?.get("segment")).toBeNull();
});

it("shows each group with the server's count, as a link", async () => {
  show();
  const groups = await screen.findByRole("group", { name: "Guests" });
  await within(groups).findByText("1,240");
  const links = within(groups).getAllByRole("link");
  expect(links.map((link) => link.textContent)).toEqual([
    "All2,318",
    "Members1,240",
    "New this month96",
    "Regulars412",
    "Not seen in 60 days530",
  ]);
  expect(links[0]).toHaveAttribute("aria-current", "true");
  expect(links[3]).toHaveAttribute("href", "/admin/customers?segment=REGULARS");
  expect(links[0]).toHaveAttribute("href", "/admin/customers");
});

it.each([
  ["MEMBERS", "Showing 1–2 of 1,240"],
  ["REGULARS", "Showing 1–2 of 412"],
  ["NOT_SEEN_LATELY", "Showing 1–2 of 530"],
])("asks the server for the group %s", async (segment, showing) => {
  address.search = `segment=${segment}`;
  show();
  await row("Noor Aziz");
  expect(asked.at(-1)?.get("segment")).toBe(segment);
  expect(screen.getByText(showing)).toBeVisible();
});

it("says so when a group is empty", async () => {
  address.search = "segment=NEW_THIS_MONTH";
  show();
  expect(
    await screen.findByText("No guest has placed a first order this month."),
  ).toBeVisible();
  expect(asked.at(-1)?.get("segment")).toBe("NEW_THIS_MONTH");
});

it("leaves search, order and page to the server", async () => {
  const user = userEvent.setup();
  address.search = "q=noor&sort=SPENT,desc&page=2";
  show();
  await row("Noor Aziz");
  const sent = asked.at(-1);
  expect(sent?.get("search")).toBe("noor");
  expect(sent?.get("sort")).toBe("SPENT");
  expect(sent?.get("page")).toBe("1");
  expect(sent?.get("size")).toBe("25");
  // A search's length is not known, so no total is claimed.
  expect(screen.getByText("Showing 26–26")).toBeVisible();
  expect(screen.getByRole("link", { name: "Previous page" })).toHaveAttribute(
    "href",
    "/admin/customers?q=noor&sort=SPENT%2Cdesc",
  );
  await user.click(screen.getByRole("button", { name: /Orders/ }));
  expect(push).toHaveBeenCalledWith(
    "/admin/customers?q=noor&sort=ORDERS%2Cdesc",
  );
});

it("opens a guest's panel with contact details, favorites and orders", async () => {
  address.search = `guest=${G1}`;
  show();
  const panel = await screen.findByRole("region", { name: "Noor Aziz" });
  expect(within(panel).getByText("Guest since March 2026")).toBeVisible();
  expect(within(panel).getByText("(555) 010-0164")).toBeVisible();
  expect(within(panel).getByText("noor@example.com")).toBeVisible();
  expect(within(panel).getByText("22 Birch Lane, Unit 3")).toBeVisible();
  expect(within(panel).getByText("$34.73")).toBeVisible();
  expect(within(panel).getByText("Chicken momo")).toBeVisible();
  expect(within(panel).getByText("× 9")).toBeVisible();
  const order = within(panel).getByRole("link", { name: /^Order\s*#1038$/ });
  expect(order).toHaveAttribute("href", "/admin/orders/o1?location=loc");
  expect(
    within(panel).getByText("Dec 16, 2025 · Delivery · Part refund"),
  ).toBeVisible();
  expect(within(panel).getByText("$71.77")).toBeVisible();
  expect(within(panel).getByRole("link", { name: /^Close/ })).toHaveAttribute(
    "href",
    "/admin/customers",
  );
});

it("disables an account after saying what that does, and undoes it", async () => {
  const user = userEvent.setup();
  address.search = `guest=${G1}`;
  show();
  const panel = await screen.findByRole("region", { name: "Noor Aziz" });
  await user.click(
    await within(panel).findByRole("button", { name: "Disable account" }),
  );
  const dialog = await screen.findByRole("dialog", {
    name: "Disable Noor Aziz’s account?",
  });
  expect(
    within(dialog).getByText(
      /will not be able to sign in\. Their past orders and their points are kept.+enable the account again here at any time/,
    ),
  ).toBeVisible();
  expect(calls).toEqual([]);
  await user.click(
    within(dialog).getByRole("button", { name: "Disable account" }),
  );
  expect(
    await within(panel).findByText(
      "Noor Aziz’s account is disabled. They cannot sign in.",
    ),
  ).toBeVisible();
  expect(calls).toEqual([{ what: "status u1", body: { status: "DISABLED" } }]);
  await user.click(
    await within(panel).findByRole("button", {
      name: "Enable the account again",
    }),
  );
  expect(
    await within(panel).findByText(
      "Noor Aziz’s account is enabled again. They can sign in.",
    ),
  ).toBeVisible();
  expect(calls.at(-1)).toEqual({
    what: "status u1",
    body: { status: "ACTIVE" },
  });
});

it("offers no account actions for a guest without an account", async () => {
  address.search = `guest=${G2}`;
  show();
  const panel = await screen.findByRole("region", { name: "Sam Kim" });
  expect(within(panel).getByText("Nothing more than once yet.")).toBeVisible();
  await waitFor(() =>
    expect(
      within(panel).queryByRole("heading", { name: "Account" }),
    ).toBeNull(),
  );
  expect(within(panel).queryByRole("button")).toBeNull();
});

it("exports the view for an owner, and says the export is recorded", async () => {
  const user = userEvent.setup();
  URL.createObjectURL = vi.fn(() => "blob:guests");
  URL.revokeObjectURL = vi.fn();
  const clicked = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  address.search = "segment=REGULARS&q=noor";
  show();
  await row("Noor Aziz");
  expect(
    screen.getByText(
      /at most 50,000 rows\. Each export is recorded in the activity log with who made it\./,
    ),
  ).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Export" }));
  await waitFor(() => expect(clicked).toHaveBeenCalled());
  expect(calls[0]?.what).toBe(
    "export ?segment=REGULARS&search=noor&locationId=loc&sort=LAST_ORDER",
  );
  clicked.mockRestore();
});

it("tells a manager what they see, and offers no export or account action", async () => {
  roles = ["MANAGER"];
  address.search = `guest=${G1}`;
  show();
  expect(
    await screen.findByText(
      /You see the guests who ordered at your locations\. Emails and phone numbers are partly hidden and addresses are not shown\..+Only an owner can export guests\./,
    ),
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: "Export" })).toBeNull();
  const panel = await screen.findByRole("region", { name: "Noor Aziz" });
  expect(within(panel).getByText("n***@example.com")).toBeVisible();
  expect(within(panel).queryByText(/Birch Lane/)).toBeNull();
  expect(
    within(panel).getByText(
      "Partly hidden for managers; the address is not shown.",
    ),
  ).toBeVisible();
  expect(within(panel).queryByRole("heading", { name: "Account" })).toBeNull();
  expect(
    screen.getByPlaceholderText("Name, whole email or full phone"),
  ).toBeVisible();
});

it("says so when a guest is not among the caller's guests", async () => {
  address.search = "guest=00000000-0000-4000-8000-000000000009";
  show();
  expect(
    await screen.findByText(
      "This guest is not among the guests of your locations.",
    ),
  ).toBeVisible();
});

it("opens no panel for anything in the address that is not an id", async () => {
  address.search = "guest=export";
  show();
  await row("Noor Aziz");
  expect(screen.queryByText("Loading this guest…")).toBeNull();
  expect(calls).toEqual([]);
});
