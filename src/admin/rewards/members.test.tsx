import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { MemberPage } from "./member-page";
import { Members } from "./members";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/promos/members",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
let roles = ["OWNER"];
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => ({
    status: "signedIn",
    profile: { id: "p", roles, managedLocationIds: ["loc"] },
  }),
}));

type Call = { what: string; body?: unknown; ifMatch?: string | null };
let calls: Call[];
let lists: string[];
let waiting: Record<string, unknown>[];
let balance: number;
let override: Record<string, unknown> | undefined;
let refuse: { status: number; code: string } | undefined;

const noor = () => ({
  userId: "u1",
  name: "Noor Aziz",
  email: roles.includes("OWNER") ? "noor@example.test" : "n***@example.test",
  accountActive: true,
  rewardsRedeemed: 4,
  version: 7,
  standing: {
    balance,
    lifetimePoints: 1240,
    joinedAt: "2026-03-09T15:00:00Z",
    tier: { id: "t2", name: "Gold" },
  },
  ...(override ? { tierOverride: override } : {}),
});

// A day of this year is written without its year, so the year stands still.
afterEach(() => vi.useRealTimers());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-27T18:00:00Z") });
  roles = ["OWNER"];
  calls = [];
  lists = [];
  balance = 310;
  override = undefined;
  refuse = undefined;
  waiting = [
    {
      id: "w1",
      userId: "u1",
      points: 600,
      reason: "Sorry about the late delivery",
      internalNote: "complaint by phone",
      requestedAt: "2026-12-26T16:00:00Z",
      status: "PENDING",
      why: "OVER_ONE_ADJUSTMENT",
    },
  ];
  const note = async (what: string, request: Request) => {
    calls.push({
      what,
      body: await request
        .clone()
        .json()
        .catch(() => undefined),
      ifMatch: request.headers.get("If-Match"),
    });
    return calls.at(-1)?.body as Record<string, unknown>;
  };
  const refused = () =>
    refuse
      ? HttpResponse.json({ code: refuse.code }, { status: refuse.status })
      : undefined;
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [{ id: "loc", name: "Downtown", timeZone: "America/Chicago" }],
      }),
    ),
    http.get("*/api/v1/locations/loc", () =>
      HttpResponse.json({ id: "loc", name: "Downtown", currency: "USD" }),
    ),
    http.get("*/api/v1/loyalty/tiers", () =>
      HttpResponse.json({
        content: [
          { id: "t1", name: "Silver", active: true },
          { id: "t2", name: "Gold", active: true },
        ],
        page: { number: 0, size: 50, totalElements: 2 },
      }),
    ),
    http.get("*/api/v1/loyalty/members", ({ request }) => {
      const asked = new URL(request.url).searchParams;
      lists.push(asked.toString());
      if (asked.get("cursor") === "next")
        return HttpResponse.json({
          members: [{ userId: "u3", name: "Tara Gurung", balance: 12 }],
        });
      if (asked.get("search") === "nobody")
        return HttpResponse.json({ members: [] });
      return HttpResponse.json({
        nextCursor: "next",
        members: [
          {
            userId: "u1",
            name: "Noor Aziz",
            email: noor().email,
            tierName: "Gold",
            tierOverridden: true,
            balance: 310,
            lastActivityAt: "2026-12-24T20:00:00Z",
          },
          {
            userId: "u2",
            name: "Priya Shah",
            email: "p***@example.test",
            balance: 0,
            leftAt: "2026-12-02T20:00:00Z",
          },
        ],
      });
    }),
    http.get("*/api/v1/loyalty/members/export", ({ request }) => {
      calls.push({ what: `export ${new URL(request.url).search}` });
      return new HttpResponse("name,email\nNoor Aziz,noor@example.test\n", {
        headers: { "Content-Type": "text/csv" },
      });
    }),
    http.get("*/api/v1/loyalty/members/u1", () => HttpResponse.json(noor())),
    http.get("*/api/v1/loyalty/members/u1/transactions", () =>
      HttpResponse.json({
        transactions: [
          {
            id: "l1",
            type: "EARN",
            points: 42,
            orderId: "o1",
            createdAt: "2026-12-24T20:00:00Z",
          },
          {
            id: "l2",
            type: "ADJUSTMENT",
            points: 100,
            reason: "Birthday gift",
            createdByName: "Asha Rai",
            internalNote: "regular since March",
            createdAt: "2026-12-20T20:00:00Z",
          },
          {
            id: "l3",
            type: "REDEEM",
            points: -200,
            rewardName: "$10 off",
            createdAt: "2026-12-12T20:00:00Z",
          },
        ],
      }),
    ),
    http.post(
      "*/api/v1/loyalty/members/u1/adjustments",
      async ({ request }) => {
        const body = await note("adjust", request);
        const answer = refused();
        if (answer) return answer;
        const points = body.points as number;
        // As the backend: a manager's big adjustment is held, not applied.
        if (!roles.includes("OWNER") && Math.abs(points) > 500)
          return HttpResponse.json(
            {
              id: "w2",
              userId: "u1",
              points,
              status: "PENDING",
              requestedAt: "2026-12-27T18:00:00Z",
            },
            { status: 202 },
          );
        balance += points;
        return HttpResponse.json({ id: "a1", points, balanceAfter: balance });
      },
    ),
    http.put(
      "*/api/v1/loyalty/members/u1/tier-override",
      async ({ request }) => {
        const body = await note("set tier", request);
        const answer = refused();
        if (answer) return answer;
        override = { inForce: true, tierId: body.tierId, tierName: "Silver" };
        return HttpResponse.json(noor());
      },
    ),
    http.delete(
      "*/api/v1/loyalty/members/u1/tier-override",
      async ({ request }) => {
        await note(`clear tier ${new URL(request.url).search}`, request);
        override = undefined;
        return new HttpResponse(null, { status: 204 });
      },
    ),
    http.get("*/api/v1/loyalty/pending-adjustments", () =>
      HttpResponse.json(waiting),
    ),
    http.post(
      "*/api/v1/loyalty/pending-adjustments/:id/:verb",
      async ({ request, params }) => {
        await note(`${params.verb} ${params.id}`, request);
        const answer = refused();
        waiting = [];
        return answer ?? HttpResponse.json({ id: params.id });
      },
    ),
  );
});

const list = () =>
  render(
    <Providers>
      <Members />
    </Providers>,
  );
const page = () =>
  render(
    <Providers>
      <MemberPage userId="u1" />
    </Providers>,
  );

it("lists the members with their tier, points and last activity", async () => {
  list();
  const rows = within(await screen.findByRole("list", { name: "Members" }));
  const first = rows.getAllByRole("listitem")[0] as HTMLElement;
  expect(first).toHaveTextContent("Noor Aziz · noor@example.test");
  expect(first).toHaveTextContent("Gold · set by staff");
  expect(first).toHaveTextContent("310 points");
  expect(first).toHaveTextContent(/Last active Dec 24/);
  expect(rows.getByRole("link", { name: "Noor Aziz" })).toHaveAttribute(
    "href",
    "/admin/promos/members/u1",
  );
  const second = rows.getAllByRole("listitem")[1] as HTMLElement;
  expect(second).toHaveTextContent("No tier");
  expect(second).toHaveTextContent(/Left the program Dec 2/);
});

it("filters, sorts and loads the next page", async () => {
  const user = userEvent.setup();
  list();
  await screen.findByText("Noor Aziz");
  await user.click(screen.getByRole("button", { name: "Show more" }));
  expect(await screen.findByText("Tara Gurung")).toBeInTheDocument();
  expect(lists.at(-1)).toContain("cursor=next");
  expect(
    screen.queryByRole("button", { name: "Show more" }),
  ).not.toBeInTheDocument();

  await user.selectOptions(screen.getByLabelText("Tier"), "No tier");
  await user.selectOptions(screen.getByLabelText("Points"), "With points");
  await user.selectOptions(screen.getByLabelText("Sort by"), "Name, A to Z");
  await waitFor(() =>
    expect(lists.at(-1)).toBe(
      "withoutTier=true&hasBalance=true&sort=name%2Casc&size=25",
    ),
  );
  await user.type(screen.getByPlaceholderText("Name or full email"), "nobody");
  expect(
    await screen.findByText(
      "No members found. To search by email, enter the full address.",
    ),
  ).toBeInTheDocument();
});

it("lets an owner export the members in view, and says that exports are recorded", async () => {
  const user = userEvent.setup();
  const made = vi.fn(() => "blob:members");
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: made, revokeObjectURL: vi.fn() }),
  );
  list();
  expect(
    await screen.findByText("Exports are recorded in the activity log."),
  ).toBeVisible();
  await screen.findByRole("option", { name: "Gold" });
  await user.selectOptions(screen.getByLabelText("Tier"), "Gold");
  await user.click(screen.getByRole("button", { name: "Export CSV" }));
  await waitFor(() => expect(made).toHaveBeenCalled());
  expect(calls.find(({ what }) => what.startsWith("export"))?.what).toBe(
    "export ?tierId=t2&sort=balance%2Cdesc",
  );
});

it("keeps the export and what waits from a manager", async () => {
  roles = ["MANAGER"];
  list();
  expect(await screen.findByText(/n\*\*\*@example.test/)).toBeInTheDocument();
  expect(
    screen.getByText(/Only an owner can see full emails and export members/),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Export/ }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("Needs your approval")).not.toBeInTheDocument();
});

it("shows an owner what waits, and approves it", async () => {
  const user = userEvent.setup();
  list();
  const card = within(
    await screen.findByRole("region", { name: "Needs your approval" }),
  );
  expect(
    await card.findByRole("link", { name: "+600 points for Noor Aziz" }),
  ).toBeInTheDocument();
  expect(
    card.getByText("Requested Dec 26 by a manager · over the 500-point limit"),
  ).toBeInTheDocument();
  expect(
    card.getByText(
      "Shown to guest: “Sorry about the late delivery” · Staff note: complaint by phone",
    ),
  ).toBeInTheDocument();
  await user.click(card.getByRole("button", { name: /^Approve/ }));
  expect(
    await card.findByText(/Approved. Noor Aziz’s balance is updated/),
  ).toBeInTheDocument();
  expect(calls.map(({ what }) => what)).toContain("approve w1");
  expect(card.getByText("No more requests.")).toBeInTheDocument();
});

it("declines, and says so when another owner was first", async () => {
  const user = userEvent.setup();
  refuse = { status: 409, code: "LOYALTY_PENDING_ADJUSTMENT_DECIDED" };
  list();
  const card = within(
    await screen.findByRole("region", { name: "Needs your approval" }),
  );
  await user.click(await card.findByRole("button", { name: /^Decline/ }));
  expect(
    await card.findByText(/already decided or has expired/),
  ).toBeInTheDocument();
  expect(calls.map(({ what }) => what)).toContain("decline w1");
});

it("shows one member's standing and history", async () => {
  page();
  expect(
    await screen.findByRole("heading", { name: "Noor Aziz" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Gold · joined Mar 2026 · 4 rewards claimed"),
  ).toBeInTheDocument();
  expect(screen.getByText("310 points")).toBeInTheDocument();
  expect(screen.getByText("1,240")).toBeInTheDocument();
  const history = within(
    await screen.findByRole("region", { name: "Points history" }),
  );
  const lines = await history.findAllByRole("listitem");
  expect(lines[0]).toHaveTextContent("Dec 24 · Earned on order+42");
  expect(
    history.getByRole("link", { name: "Earned on order" }),
  ).toHaveAttribute("href", "/admin/orders/o1");
  expect(lines[1]).toHaveTextContent(
    "Dec 20 · Adjustment: “Birthday gift” · by Asha Rai",
  );
  expect(lines[1]).toHaveTextContent("Staff note: regular since March");
  expect(lines[2]).toHaveTextContent("Dec 12 · Spent on $10 off−200");
});

it("sends a manager's big adjustment for approval, and says the balance waits", async () => {
  const user = userEvent.setup();
  roles = ["MANAGER"];
  page();
  await screen.findByRole("heading", { name: "Noor Aziz" });
  expect(
    screen.queryByRole("button", { name: "Set tier" }),
  ).not.toBeInTheDocument();
  expect(screen.getByText(/More needs owner approval/)).toBeInTheDocument();
  await user.type(screen.getByLabelText("Points"), "600");
  expect(
    screen.getByText(
      /600 points need owner approval. Noor’s balance won’t change until then/,
    ),
  ).toBeInTheDocument();
  await user.type(
    screen.getByLabelText("Reason (shown to guest)"),
    "Sorry about the late delivery",
  );
  await user.type(
    screen.getByLabelText("Staff note (optional)"),
    "complaint by phone",
  );
  await user.click(screen.getByRole("button", { name: "Send for approval" }));
  expect(
    await screen.findByText(
      /Sent for approval. Noor’s balance won’t change until an owner approves/,
    ),
  ).toBeInTheDocument();
  expect(calls.at(-1)).toMatchObject({
    what: "adjust",
    body: {
      points: 600,
      reason: "Sorry about the late delivery",
      internalNote: "complaint by phone",
    },
  });
  expect(screen.getByText("310 points")).toBeInTheDocument();
});

it("adds a manager's small adjustment at once", async () => {
  const user = userEvent.setup();
  roles = ["MANAGER"];
  page();
  await screen.findByRole("heading", { name: "Noor Aziz" });
  await user.type(screen.getByLabelText("Points"), "50");
  await user.type(
    screen.getByLabelText("Reason (shown to guest)"),
    "Thanks for waiting",
  );
  await user.click(screen.getByRole("button", { name: "Add points" }));
  expect(await screen.findByText(/50 points added/)).toBeInTheDocument();
  expect(await screen.findByText("360 points")).toBeInTheDocument();
});

it("takes points as an owner, never more than they hold", async () => {
  const user = userEvent.setup();
  page();
  await screen.findByRole("heading", { name: "Noor Aziz" });
  // An owner has no limit to be told about.
  expect(screen.queryByText(/Managers can add/)).not.toBeInTheDocument();
  await user.click(screen.getByLabelText("Remove points"));
  await user.type(screen.getByLabelText("Points"), "900");
  await user.click(screen.getByRole("button", { name: "Remove points" }));
  expect(
    await screen.findByText("This member has 310 points. Enter 310 or fewer."),
  ).toBeInTheDocument();
  expect(screen.getByText("Enter a reason.")).toBeInTheDocument();
  expect(calls).toEqual([]);

  await user.clear(screen.getByLabelText("Points"));
  await user.type(screen.getByLabelText("Points"), "200");
  await user.type(
    screen.getByLabelText("Reason (shown to guest)"),
    "Added twice by mistake",
  );
  await user.click(screen.getByRole("button", { name: "Remove points" }));
  expect(await screen.findByText(/200 points removed/)).toBeInTheDocument();
  expect(calls.at(-1)?.body).toEqual({
    points: -200,
    reason: "Added twice by mistake",
  });
});

it("says the backend's refusal when someone changes their own points", async () => {
  const user = userEvent.setup();
  refuse = { status: 422, code: "LOYALTY_ADJUSTMENT_SELF" };
  page();
  await screen.findByRole("heading", { name: "Noor Aziz" });
  await user.type(screen.getByLabelText("Points"), "5");
  await user.type(screen.getByLabelText("Reason (shown to guest)"), "Test");
  await user.click(screen.getByRole("button", { name: "Add points" }));
  expect(
    await screen.findByText(
      "You can’t change your own points. Ask another manager or an owner.",
    ),
  ).toBeInTheDocument();
});

it("lets an owner put a member in a tier, then clear it", async () => {
  const user = userEvent.setup();
  page();
  await user.click(await screen.findByRole("button", { name: "Set tier" }));
  const dialog = within(await screen.findByRole("dialog"));
  await user.click(dialog.getByRole("button", { name: "Save tier" }));
  expect(await dialog.findByText("Choose a tier.")).toBeInTheDocument();
  await user.selectOptions(dialog.getByLabelText("Tier"), "Silver");
  await user.type(
    dialog.getByLabelText("Staff note (optional)"),
    "Press visit",
  );
  await user.click(dialog.getByRole("button", { name: "Save tier" }));
  expect(
    await screen.findByText("Noor is Silver until removed."),
  ).toBeInTheDocument();
  expect(calls.at(-1)).toEqual({
    what: "set tier",
    body: { tierId: "t1", note: "Press visit" },
    ifMatch: '"7"',
  });
  expect(
    await screen.findByText(
      "Silver until removed (set by staff) · joined Mar 2026 · 4 rewards claimed",
    ),
  ).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Edit tier" }));
  await user.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "Remove",
    }),
  );
  expect(
    await screen.findByText("Removed. Noor’s tier is based on points again."),
  ).toBeInTheDocument();
  expect(calls.at(-1)).toMatchObject({ what: "clear tier ", ifMatch: '"7"' });
});
