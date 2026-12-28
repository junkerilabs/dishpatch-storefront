import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { ProgramEditor } from "./program-editor";
import { RewardEditor } from "./reward-editor";
import { RewardsProgram } from "./rewards-program";

const address = { search: "" };
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/promos",
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => ({ push: vi.fn(), replace }),
}));
let roles = ["OWNER"];
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => ({
    status: "signedIn",
    profile: { id: "p", roles, managedLocationIds: ["loc"] },
  }),
}));

type Row = Record<string, unknown> & { id: string; version: number };
let program: Record<string, unknown> & { version: number };
let rewards: Row[];
let tiers: Row[];
let calls: { what: string; body?: unknown; ifMatch?: string | null }[];
let refuse: { status: number; code: string } | undefined;

beforeEach(() => {
  roles = ["OWNER"];
  address.search = "";
  replace.mockClear();
  calls = [];
  refuse = undefined;
  program = {
    enabled: true,
    pointsPerDollar: "1.00",
    signupBonus: 50,
    pointsDiscountEnabled: true,
    redeemPoints: 100,
    redeemValue: "5.00",
    minRedeemPoints: 100,
    maxRedeemPercent: 50,
    expiryEnabled: false,
    expiryMonths: 12,
    tiersEnabled: true,
    tierWindowMonths: 12,
    locationIds: [],
    version: 3,
  };
  rewards = [
    {
      id: "r1",
      name: "Free sel roti",
      type: "FREE_ITEM",
      menuItemId: "i2",
      pointsCost: 150,
      redemptionCount: 212,
      status: "ACTIVE",
      active: true,
      version: 2,
    },
    {
      id: "r2",
      name: "$5 off",
      type: "AMOUNT_OFF",
      amountOff: "5.00",
      pointsCost: 100,
      redemptionCount: 87,
      status: "PAUSED",
      active: false,
      version: 0,
    },
    {
      id: "r3",
      name: "Dashain plate",
      type: "PERCENT_OFF",
      percentOff: 20,
      pointsCost: 300,
      redemptionCount: 4,
      status: "ARCHIVED",
      archivedAt: "2026-11-01T05:00:00Z",
      active: true,
      version: 5,
    },
  ];
  tiers = [
    {
      id: "t1",
      name: "Silver",
      minPoints: 0,
      earnMultiplier: "1.00",
      active: true,
      memberCount: 412,
      version: 0,
    },
    {
      id: "t2",
      name: "Gold",
      minPoints: 500,
      earnMultiplier: "1.50",
      benefits: "Free delivery",
      active: true,
      memberCount: 58,
      version: 1,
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
  const paged = (content: Row[]) =>
    HttpResponse.json({
      content,
      page: { number: 0, size: 50, totalElements: content.length },
    });
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [
          { id: "loc", name: "Downtown", timeZone: "America/Chicago" },
          { id: "loc2", name: "Riverside", timeZone: "America/Chicago" },
        ],
      }),
    ),
    http.get("*/api/v1/locations/loc", () =>
      HttpResponse.json({ id: "loc", name: "Downtown", currency: "USD" }),
    ),
    http.get("*/api/v1/menu/categories", ({ request }) =>
      HttpResponse.json(
        new URL(request.url).searchParams.get("locationId")
          ? []
          : [{ id: "c1", name: "Mains", version: 1 }],
      ),
    ),
    http.get("*/api/v1/menu/items", () =>
      HttpResponse.json([
        { id: "i1", categoryId: "c1", name: "Chicken momo", version: 1 },
        { id: "i2", categoryId: "c1", name: "Sel roti", version: 1 },
      ]),
    ),
    http.get("*/api/v1/loyalty/settings", () => HttpResponse.json(program)),
    http.put("*/api/v1/loyalty/settings", async ({ request }) => {
      const body = await note("program", request);
      if (request.headers.get("If-Match") !== `"${program.version}"`)
        return HttpResponse.json(
          { code: "PRECONDITION_FAILED" },
          { status: 412 },
        );
      program = { ...body, version: program.version + 1 };
      return HttpResponse.json(program);
    }),
    http.get("*/api/v1/loyalty/stats", ({ request }) => {
      void note(`stats ${new URL(request.url).search}`, request);
      return HttpResponse.json({
        issued: 18420,
        redeemed: 6200,
        activeMembers: 318,
        membersWithPoints: 1052,
        outstandingPoints: 96400,
        outstandingValue: "4820.00",
      });
    }),
    http.get("*/api/v1/loyalty/rewards", ({ request }) => {
      const archived = new URL(request.url).searchParams
        .getAll("status")
        .includes("ARCHIVED");
      return paged(
        rewards.filter((reward) => Boolean(reward.archivedAt) === archived),
      );
    }),
    http.get("*/api/v1/loyalty/rewards/:id", ({ params }) => {
      const reward = rewards.find(({ id }) => id === params.id);
      return reward
        ? HttpResponse.json(reward)
        : HttpResponse.json({}, { status: 404 });
    }),
    http.post("*/api/v1/loyalty/rewards", async ({ request }) => {
      const body = await note("create reward", request);
      return (
        refused() ??
        HttpResponse.json({ ...body, id: "new", version: 0 }, { status: 201 })
      );
    }),
    http.put("*/api/v1/loyalty/rewards/:id", async ({ request, params }) => {
      const body = await note(`update reward ${params.id}`, request);
      return (
        refused() ?? HttpResponse.json({ ...body, id: params.id, version: 3 })
      );
    }),
    http.delete("*/api/v1/loyalty/rewards/:id", async ({ request, params }) => {
      await note(`archive reward ${params.id}`, request);
      const reward = rewards.find(({ id }) => id === params.id);
      if (reward) reward.archivedAt = "2026-12-01T00:00:00Z";
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(
      "*/api/v1/loyalty/rewards/:id/restore",
      async ({ request, params }) => {
        await note(`restore reward ${params.id}`, request);
        const reward = rewards.find(({ id }) => id === params.id);
        if (reward) reward.archivedAt = undefined;
        return HttpResponse.json(reward);
      },
    ),
    http.get("*/api/v1/loyalty/tiers", () => paged(tiers)),
    http.get("*/api/v1/loyalty/campaigns", () => paged([])),
    http.post("*/api/v1/loyalty/tiers", async ({ request }) => {
      const body = await note("create tier", request);
      const answer = refused();
      if (answer) return answer;
      tiers.push({ ...body, id: "t3", memberCount: 0, version: 0 });
      return HttpResponse.json(tiers.at(-1), { status: 201 });
    }),
    http.put("*/api/v1/loyalty/tiers/:id", async ({ request, params }) => {
      const body = await note(`update tier ${params.id}`, request);
      return refused() ?? HttpResponse.json({ ...body, id: params.id });
    }),
    http.delete("*/api/v1/loyalty/tiers/:id", async ({ request, params }) => {
      await note(`archive tier ${params.id}`, request);
      const answer = refused();
      if (answer) return answer;
      tiers = tiers.filter(({ id }) => id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
  );
});

const summary = (owner = true) =>
  render(
    <Providers>
      <RewardsProgram
        owner={owner}
        ready
        timeZone="America/Chicago"
        currency="USD"
        itemName={(id) => (id === "i2" ? "Sel roti" : undefined)}
        locationName={() => undefined}
      />
    </Providers>,
  );
const did = (what: string) => calls.find((call) => call.what === what);

it("sums up the program, its rewards and its tiers", async () => {
  summary();
  const band = await screen.findByLabelText("The rewards program this month");
  expect(band).toHaveTextContent("Members with points1,052");
  expect(band).toHaveTextContent("worth $4,820.00 if all were spent");
  expect(
    calls.some((call) => /^stats \?from=\d{4}-\d\d-01&to=/.test(call.what)),
  ).toBe(true);

  const card = screen.getByRole("region", { name: "Rewards program" });
  expect(card).toHaveTextContent("Runs at every location.");
  expect(card).toHaveTextContent("Earning1 pointfor every $1 spent");
  expect(card).toHaveTextContent("Spending100 pointstake $5.00 off an order");

  const first = (
    await screen.findByText("Free sel roti", { selector: ".font-bold" })
  ).closest("li");
  expect(first).toHaveTextContent("a free Sel roti");
  expect(first).toHaveTextContent("150 points");
  expect(first).toHaveTextContent("212 claimed");
  const paused = screen
    .getByText("$5 off", { selector: ".font-bold" })
    .closest("li");
  expect(paused).toHaveTextContent("Switched off");
  expect(screen.queryByText("Dashain plate")).not.toBeInTheDocument();

  const gold = screen
    .getByText("Gold", { selector: ".font-bold" })
    .closest("li");
  expect(gold).toHaveTextContent("58 guests");
  expect(gold).toHaveTextContent(
    "500 points in the last 12 months · earns 1.5× points",
  );
  expect(gold).toHaveTextContent("Free delivery");
  expect(
    screen.getByText("Silver", { selector: ".font-bold" }).closest("li"),
  ).toHaveTextContent("From the first order");
});

it("lets a manager read the program and change nothing", async () => {
  roles = ["MANAGER"];
  summary(false);
  await screen.findAllByText("Free sel roti");
  expect(screen.queryByRole("link", { name: "Edit program" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Add reward" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Add tier" })).toBeNull();
  expect(screen.queryByRole("button", { name: /Archive/ })).toBeNull();
});

it("says so when the program is off", async () => {
  program.enabled = false;
  summary();
  expect(
    await screen.findByText(/The program is off: guests do not earn points/),
  ).toBeVisible();
});

it("archives a reward and brings one back", async () => {
  const user = userEvent.setup();
  summary();
  await user.click(
    await screen.findByRole("button", { name: /Archive\s*Free sel roti/ }),
  );
  const dialog = screen.getByRole("dialog", { name: "Archive Free sel roti?" });
  expect(dialog).toHaveTextContent("Rewards already claimed stay as they are");
  await user.click(
    within(dialog).getByRole("button", { name: "Archive reward" }),
  );
  await waitFor(() => expect(did("archive reward r1")?.ifMatch).toBe('"2"'));
  await waitFor(() =>
    expect(screen.queryAllByText("Free sel roti")).toHaveLength(0),
  );

  await user.click(
    screen.getByRole("button", { name: "Show archived rewards" }),
  );
  await user.click(
    await screen.findByRole("button", { name: /Bring back\s*Dashain plate/ }),
  );
  await waitFor(() => expect(did("restore reward r3")?.ifMatch).toBe('"5"'));
});

it("adds a tier, and says a tier cannot be brought back", async () => {
  const user = userEvent.setup();
  summary();
  await user.click(await screen.findByRole("button", { name: "Add tier" }));
  const dialog = screen.getByRole("dialog", { name: "Add a tier" });
  await user.click(within(dialog).getByRole("button", { name: "Save tier" }));
  expect(within(dialog).getByLabelText("Name")).toBeInvalid();
  await user.type(within(dialog).getByLabelText("Name"), "Platinum");
  await user.clear(within(dialog).getByLabelText("Points that reach it"));
  await user.type(
    within(dialog).getByLabelText("Points that reach it"),
    "1000",
  );
  await user.clear(
    within(dialog).getByLabelText("Points earned are multiplied by"),
  );
  await user.type(
    within(dialog).getByLabelText("Points earned are multiplied by"),
    "2",
  );
  expect(dialog).toHaveTextContent(
    "Platinum: 1,000 points in the last 12 months. A $40.00 order earns 80 points, not 40.",
  );
  refuse = { status: 409, code: "LOYALTY_TIER_NAME_TAKEN" };
  await user.click(within(dialog).getByRole("button", { name: "Save tier" }));
  expect(
    await within(dialog).findByText(/Another tier already has this name/),
  ).toBeVisible();
  refuse = undefined;
  await user.click(within(dialog).getByRole("button", { name: "Save tier" }));
  await waitFor(() =>
    expect(
      calls.filter((call) => call.what === "create tier").at(-1)?.body,
    ).toEqual({
      name: "Platinum",
      minPoints: 1000,
      earnMultiplier: "2.00",
      active: true,
    }),
  );
  expect(
    await screen.findByRole("button", { name: /Edit\s*Platinum/ }),
  ).toBeVisible();

  await user.click(screen.getByRole("button", { name: /Archive\s*Gold/ }));
  const ask = screen.getByRole("dialog", { name: "Archive the Gold tier?" });
  expect(ask).toHaveTextContent("58 guests fall to the tier below");
  expect(ask).toHaveTextContent("A tier cannot be brought back");
  refuse = { status: 409, code: "LOYALTY_TIER_IN_USE" };
  await user.click(within(ask).getByRole("button", { name: "Archive tier" }));
  expect(
    await within(ask).findByText(/still needs this tier as its smallest tier/),
  ).toBeVisible();
  refuse = undefined;
  await user.click(within(ask).getByRole("button", { name: "Archive tier" }));
  await waitFor(() => expect(did("archive tier t2")?.ifMatch).toBe('"1"'));
});

const editProgram = () =>
  render(
    <Providers>
      <ProgramEditor />
    </Providers>,
  );

it("warns before points lose worth, and saves the program", async () => {
  const user = userEvent.setup();
  editProgram();
  const value = await screen.findByLabelText("What one block takes off");
  await waitFor(() => expect(value).toHaveValue("5.00"));
  await waitFor(() =>
    expect(
      screen.getByRole("region", { name: "What this means" }),
    ).toHaveTextContent(
      "A $40.00 order earns 40 points. 200 points take $10.00 off, and points pay at most $20.00 of this order.",
    ),
  );
  await user.clear(value);
  await user.type(value, "2.50");
  expect(
    await screen.findByText(
      "This makes points worth less. 1,052 members hold 96,400 points, worth $4,820.00 now and $2,410.00 after this change.",
    ),
  ).toBeVisible();

  await user.clear(screen.getByLabelText("Fewest points a member can use"));
  await user.type(screen.getByLabelText("Fewest points a member can use"), "5");
  await user.click(screen.getByRole("button", { name: "Save program" }));
  expect(screen.getByLabelText("Fewest points a member can use")).toBeInvalid();
  expect(did("program")).toBeUndefined();
  await user.type(
    screen.getByLabelText("Fewest points a member can use"),
    "00",
  );
  await user.click(screen.getByRole("checkbox", { name: "Riverside" }));
  await user.click(screen.getByRole("button", { name: "Save program" }));
  await waitFor(() =>
    expect(did("program")).toEqual({
      what: "program",
      ifMatch: '"3"',
      body: {
        enabled: true,
        pointsPerDollar: "1.00",
        signupBonus: 50,
        pointsDiscountEnabled: true,
        redeemPoints: 100,
        redeemValue: "2.50",
        minRedeemPoints: 500,
        maxRedeemPercent: 50,
        expiryEnabled: false,
        expiryMonths: 12,
        tiersEnabled: true,
        tierWindowMonths: 12,
        locationIds: ["loc2"],
      },
    }),
  );
  expect(
    await screen.findByText("Saved. Orders from now on follow the new rules."),
  ).toBeVisible();
});

it("says members keep their points when the program is turned off", async () => {
  const user = userEvent.setup();
  editProgram();
  const on = await screen.findByRole("checkbox", {
    name: "The rewards program is on",
  });
  await waitFor(() => expect(on).toBeChecked());
  await user.click(on);
  expect(
    await screen.findByText(/Members keep their 96,400 points/),
  ).toBeVisible();
});

it("offers a newer program when someone else saved first", async () => {
  const user = userEvent.setup();
  editProgram();
  const bonus = await screen.findByLabelText(
    "Points with a member’s first order",
  );
  await waitFor(() => expect(bonus).toHaveValue("50"));
  program.version = 4;
  await user.clear(bonus);
  await user.type(bonus, "75");
  await user.click(screen.getByRole("button", { name: "Save program" }));
  expect(
    await screen.findByRole("button", { name: /newer|latest/i }),
  ).toBeVisible();
});

it("keeps the program's rules from a manager", async () => {
  roles = ["MANAGER"];
  editProgram();
  expect(
    await screen.findByText("The program’s rules are an owner’s to set"),
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: "Save program" })).toBeNull();
});

const editReward = (rewardId?: string) =>
  render(
    <Providers>
      <RewardEditor rewardId={rewardId} />
    </Providers>,
  );

it("makes a reward with only its kind's fields", async () => {
  const user = userEvent.setup();
  editReward();
  const pick = await screen.findByLabelText("Item that is free");
  expect(screen.queryByLabelText("Amount to take off")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Save reward" }));
  expect(screen.getByLabelText("Name")).toBeInvalid();
  expect(pick).toBeInvalid();
  expect(did("create reward")).toBeUndefined();

  await user.type(screen.getByLabelText("Name"), "10% off");
  await user.type(screen.getByLabelText("Cost in points"), "250");
  await user.click(screen.getByRole("radio", { name: "Percent off" }));
  expect(screen.queryByLabelText("Item that is free")).toBeNull();
  await user.type(screen.getByLabelText("Percent to take off"), "10");
  await user.type(screen.getByLabelText("Most it can take off"), "8");
  await user.selectOptions(
    await screen.findByLabelText("Smallest tier"),
    await screen.findByRole("option", { name: "Gold" }),
  );
  await user.type(screen.getByLabelText("Times one member can claim it"), "1");
  expect(
    screen.getByRole("region", { name: "In one sentence" }),
  ).toHaveTextContent(
    "Gold members with 250 points can claim 10% off an order, up to $8.00, at every location, with no end date. Once per member.",
  );
  await user.click(screen.getByRole("button", { name: "Save reward" }));
  await waitFor(() =>
    expect(did("create reward")?.body).toEqual({
      name: "10% off",
      type: "PERCENT_OFF",
      pointsCost: 250,
      percentOff: 10,
      maxDiscount: "8.00",
      minTierId: "t2",
      maxPerMember: 1,
      active: true,
      locationIds: [],
      displayOrder: 0,
    }),
  );
  await waitFor(() =>
    expect(replace).toHaveBeenCalledWith("/admin/promos/rewards/new?saved=1"),
  );
});

it("changes a saved reward with the version it read", async () => {
  const user = userEvent.setup();
  editReward("r1");
  const name = await screen.findByLabelText("Name");
  await waitFor(() => expect(name).toHaveValue("Free sel roti"));
  await waitFor(() =>
    expect(screen.getByLabelText("Item that is free")).toHaveValue("i2"),
  );
  await user.clear(screen.getByLabelText("Cost in points"));
  await user.type(screen.getByLabelText("Cost in points"), "120");
  refuse = { status: 409, code: "LOYALTY_MENU_ITEM_UNKNOWN" };
  await user.click(screen.getByRole("button", { name: "Save reward" }));
  expect(
    await screen.findByText(/The menu item this names no longer exists/),
  ).toBeVisible();
  refuse = undefined;
  await user.click(screen.getByRole("button", { name: "Save reward" }));
  await waitFor(() =>
    expect(
      calls.filter((call) => call.what === "update reward r1").at(-1),
    ).toMatchObject({
      ifMatch: '"2"',
      body: { name: "Free sel roti", pointsCost: 120, menuItemId: "i2" },
    }),
  );
  expect(
    await screen.findByText("Saved. Claims from now on follow the new terms."),
  ).toBeVisible();
});

it("says an archived reward is archived", async () => {
  editReward("r3");
  expect(await screen.findByText("This reward is archived")).toBeVisible();
});
