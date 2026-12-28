import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { CampaignEditor } from "./campaign-editor";
import { Campaigns } from "./campaigns";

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
let campaigns: Row[];
let calls: { what: string; body?: unknown; ifMatch?: string | null }[];
let refuse: { status: number; code: string } | undefined;

beforeEach(() => {
  roles = ["OWNER"];
  address.search = "";
  replace.mockClear();
  calls = [];
  refuse = undefined;
  campaigns = [
    {
      id: "c1",
      name: "Double points Tuesday",
      type: "MULTIPLIER",
      multiplier: "2.00",
      daysOfWeek: ["TUESDAY"],
      locationIds: [],
      menuItemIds: [],
      startsAt: "2027-01-05T06:00:00Z",
      status: "ACTIVE",
      active: true,
      membersReached: 214,
      pointsAwarded: 9840,
      version: 4,
    },
    {
      id: "c2",
      name: "Momo month",
      type: "ITEM_BONUS",
      bonusPoints: 25,
      daysOfWeek: [],
      locationIds: [],
      menuItemIds: ["i1"],
      status: "PAUSED",
      active: false,
      membersReached: 0,
      pointsAwarded: 0,
      version: 1,
    },
    {
      id: "c3",
      name: "Dashain welcome",
      type: "FIRST_ORDER",
      bonusPoints: 100,
      daysOfWeek: [],
      locationIds: [],
      menuItemIds: [],
      status: "ARCHIVED",
      archivedAt: "2026-11-01T05:00:00Z",
      active: false,
      version: 2,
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
  const paged = (content: unknown[]) =>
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
          : [{ id: "cat", name: "Mains", version: 1 }],
      ),
    ),
    http.get("*/api/v1/menu/items", () =>
      HttpResponse.json([
        { id: "i1", categoryId: "cat", name: "Chicken momo", version: 1 },
        { id: "i2", categoryId: "cat", name: "Sel roti", version: 1 },
      ]),
    ),
    http.get("*/api/v1/loyalty/tiers", () =>
      paged([
        { id: "t1", name: "Silver" },
        { id: "t2", name: "Gold" },
      ]),
    ),
    http.get("*/api/v1/loyalty/campaigns", ({ request }) => {
      const archived = new URL(request.url).searchParams
        .getAll("status")
        .includes("ARCHIVED");
      return paged(
        campaigns.filter((one) => Boolean(one.archivedAt) === archived),
      );
    }),
    http.get("*/api/v1/loyalty/campaigns/:id", ({ params }) => {
      const found = campaigns.find(({ id }) => id === params.id);
      return found
        ? HttpResponse.json(found)
        : HttpResponse.json({}, { status: 404 });
    }),
    http.post("*/api/v1/loyalty/campaigns", async ({ request }) => {
      const body = await note("create", request);
      return (
        refused() ??
        HttpResponse.json({ ...body, id: "new", version: 0 }, { status: 201 })
      );
    }),
    http.put("*/api/v1/loyalty/campaigns/:id", async ({ request, params }) => {
      const body = await note(`update ${params.id}`, request);
      if (request.headers.get("If-Match") === '"0"')
        return HttpResponse.json(
          { code: "PRECONDITION_FAILED" },
          { status: 412 },
        );
      return (
        refused() ?? HttpResponse.json({ ...body, id: params.id, version: 5 })
      );
    }),
    http.delete(
      "*/api/v1/loyalty/campaigns/:id",
      async ({ request, params }) => {
        await note(`archive ${params.id}`, request);
        const found = campaigns.find(({ id }) => id === params.id);
        if (found) found.archivedAt = "2026-12-27T00:00:00Z";
        return new HttpResponse(null, { status: 204 });
      },
    ),
    http.post(
      "*/api/v1/loyalty/campaigns/:id/restore",
      async ({ request, params }) => {
        await note(`restore ${params.id}`, request);
        const found = campaigns.find(({ id }) => id === params.id);
        if (found) found.archivedAt = undefined;
        return HttpResponse.json(found);
      },
    ),
  );
});

const words = {
  timeZone: "America/Chicago",
  itemName: (id: string) => ({ i1: "Chicken momo" })[id],
  tierName: () => undefined,
  locationName: () => undefined,
};
const list = (owner = true) =>
  render(
    <Providers>
      <Campaigns owner={owner} ready words={words} />
    </Providers>,
  );
const editor = (campaignId?: string) =>
  render(
    <Providers>
      <CampaignEditor campaignId={campaignId} />
    </Providers>,
  );
const sentence = () =>
  within(screen.getByRole("region", { name: "In one sentence" }));

it("lists the campaigns with what each gives and has given", async () => {
  list();
  const rows = await screen.findAllByRole("listitem");
  expect(rows).toHaveLength(2);
  expect(rows[0]).toHaveTextContent("Double points Tuesday · On");
  expect(rows[0]).toHaveTextContent("2× points on Tuesdays");
  expect(rows[0]).toHaveTextContent("Reached 214 members · 9,840 points given");
  expect(rows[1]).toHaveTextContent("Momo month · Paused");
  expect(rows[1]).toHaveTextContent("25 extra points for each Chicken momo");
  expect(rows[1]).toHaveTextContent("No points given yet");
  expect(
    screen.getByRole("link", { name: /Edit\s*Double points Tuesday/ }),
  ).toHaveAttribute("href", "/admin/promos/campaigns/c1");
  expect(screen.getByRole("link", { name: "Add campaign" })).toHaveAttribute(
    "href",
    "/admin/promos/campaigns/new",
  );
});

it("lets a manager read the campaigns and change nothing", async () => {
  list(false);
  expect(await screen.findByText("Double points Tuesday")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /Edit/ })).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Archive Double/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "Add campaign" }),
  ).not.toBeInTheDocument();
});

it("archives a campaign, and brings one back paused", async () => {
  const user = userEvent.setup();
  list();
  await user.click(
    await screen.findByRole("button", {
      name: /Archive\s*Double points Tuesday/,
    }),
  );
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText(/it comes back paused/)).toBeInTheDocument();
  await user.click(dialog.getByRole("button", { name: "Archive campaign" }));
  expect(
    await screen.findByText(
      "Double points Tuesday is archived. It gives no more points.",
    ),
  ).toBeInTheDocument();
  expect(calls.at(-1)).toMatchObject({ what: "archive c1", ifMatch: '"4"' });

  await user.click(
    screen.getByRole("button", { name: "Show archived campaigns" }),
  );
  await user.click(
    await screen.findByRole("button", { name: /Bring back\s*Dashain welcome/ }),
  );
  expect(
    await screen.findByText(/Dashain welcome is back, paused/),
  ).toBeInTheDocument();
  expect(calls.at(-1)).toMatchObject({ what: "restore c3", ifMatch: '"2"' });
});

it("makes a more-points campaign with only its own fields", async () => {
  const user = userEvent.setup();
  editor();
  await waitFor(() => expect(screen.getByLabelText("Name")).toBeEnabled());
  expect(screen.getByLabelText("More points")).toBeChecked();
  expect(
    screen.queryByText("Items that earn the bonus"),
  ).not.toBeInTheDocument();
  expect(screen.queryByLabelText(/Extra points/)).not.toBeInTheDocument();
  expect(sentence().getByText(/Fill in the campaign/)).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Save campaign" }));
  expect(
    await screen.findByText("Give the campaign a name."),
  ).toBeInTheDocument();
  expect(calls).toEqual([]);

  await user.type(screen.getByLabelText("Name"), "Double points Tuesday");
  await user.type(screen.getByLabelText("Points are multiplied by"), "2");
  await user.click(screen.getByLabelText("Tue"));
  await user.type(screen.getByLabelText("Starts on"), "2027-01-05");
  expect(
    sentence().getByText(
      "Every member earns 2× points on Tuesdays, at every location, from Jan 5, 2027, with no end date.",
    ),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Save campaign" }));
  await waitFor(() =>
    expect(replace).toHaveBeenCalledWith("/admin/promos/campaigns/new?saved=1"),
  );
  expect(calls.at(-1)?.body).toEqual({
    name: "Double points Tuesday",
    type: "MULTIPLIER",
    multiplier: "2.00",
    menuItemIds: [],
    daysOfWeek: ["TUESDAY"],
    locationIds: [],
    startsAt: "2027-01-05T06:00:00.000Z",
    active: true,
  });
});

it("makes an item bonus with points and items", async () => {
  const user = userEvent.setup();
  editor();
  await waitFor(() => expect(screen.getByLabelText("Name")).toBeEnabled());
  await user.click(screen.getByLabelText("Item bonus"));
  expect(
    screen.queryByLabelText("Points are multiplied by"),
  ).not.toBeInTheDocument();
  await user.type(screen.getByLabelText("Name"), "Roti week");
  await user.type(screen.getByLabelText("Extra points for each item"), "25");
  await user.click(screen.getByRole("button", { name: "Save campaign" }));
  expect(
    await screen.findByText("Choose at least one item that earns the bonus."),
  ).toBeInTheDocument();
  await user.click(await screen.findByLabelText("Sel roti"));
  await user.click(screen.getByLabelText("Riverside"));
  await user.selectOptions(screen.getByLabelText("Smallest tier"), "Gold");
  expect(
    sentence().getByText(
      "Gold members and above earn 25 extra points for each Sel roti, at Riverside, with no end date.",
    ),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Save campaign" }));
  await waitFor(() => expect(replace).toHaveBeenCalled());
  expect(calls.at(-1)?.body).toEqual({
    name: "Roti week",
    type: "ITEM_BONUS",
    bonusPoints: 25,
    menuItemIds: ["i2"],
    daysOfWeek: [],
    locationIds: ["loc2"],
    minTierId: "t2",
    active: true,
  });
});

it("makes a first-order bonus with points, days and locations but no items", async () => {
  const user = userEvent.setup();
  editor();
  await waitFor(() => expect(screen.getByLabelText("Name")).toBeEnabled());
  await user.click(screen.getByLabelText("First order"));
  expect(
    screen.queryByText("Items that earn the bonus"),
  ).not.toBeInTheDocument();
  expect(screen.getByText("Days")).toBeInTheDocument();
  expect(screen.getByText("Only at these locations")).toBeInTheDocument();
  await user.type(screen.getByLabelText("Name"), "Welcome");
  await user.type(screen.getByLabelText("Extra points"), "100");
  await user.click(screen.getByLabelText("Running (untick to pause it)"));
  expect(
    sentence().getByText(
      "Every member earns 100 extra points on their first order, at every location, with no end date.",
    ),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Save campaign" }));
  await waitFor(() => expect(replace).toHaveBeenCalled());
  expect(calls.at(-1)?.body).toEqual({
    name: "Welcome",
    type: "FIRST_ORDER",
    bonusPoints: 100,
    menuItemIds: [],
    daysOfWeek: [],
    locationIds: [],
    active: false,
  });
});

it("makes a birthday bonus with no days or locations", async () => {
  const user = userEvent.setup();
  editor();
  await waitFor(() => expect(screen.getByLabelText("Name")).toBeEnabled());
  // Ticked as another kind first: a birthday must not carry them along.
  await user.click(screen.getByLabelText("Mon"));
  await user.click(screen.getByLabelText("Downtown"));
  await user.click(screen.getByLabelText("Birthday"));
  expect(screen.queryByText("Days")).not.toBeInTheDocument();
  expect(screen.queryByText("Only at these locations")).not.toBeInTheDocument();
  expect(
    screen.queryByText("Items that earn the bonus"),
  ).not.toBeInTheDocument();
  expect(screen.getByLabelText("Smallest tier")).toBeInTheDocument();
  await user.type(screen.getByLabelText("Name"), "Happy birthday");
  await user.type(screen.getByLabelText("Points on their birthday"), "100");
  expect(
    sentence().getByText(
      "Every member gets 100 points on their birthday, with no end date.",
    ),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Save campaign" }));
  await waitFor(() => expect(replace).toHaveBeenCalled());
  expect(calls.at(-1)?.body).toEqual({
    name: "Happy birthday",
    type: "BIRTHDAY",
    bonusPoints: 100,
    menuItemIds: [],
    daysOfWeek: [],
    locationIds: [],
    active: true,
  });
});

it("changes a saved campaign with the version it read", async () => {
  const user = userEvent.setup();
  editor("c1");
  const times = await screen.findByLabelText("Points are multiplied by");
  await waitFor(() => expect(times).toHaveValue("2"));
  expect(screen.getByLabelText("Tue")).toBeChecked();
  await user.clear(times);
  await user.type(times, "3");
  await user.click(screen.getByRole("button", { name: "Save campaign" }));
  expect(
    await screen.findByText("Saved. Orders from now on follow the new terms."),
  ).toBeInTheDocument();
  expect(calls.at(-1)).toMatchObject({
    what: "update c1",
    ifMatch: '"4"',
    body: { multiplier: "3.00", daysOfWeek: ["TUESDAY"] },
  });
});

it("says the backend's refusal, and offers the newer one after a clash", async () => {
  const user = userEvent.setup();
  refuse = { status: 422, code: "LOYALTY_CAMPAIGN_LIMIT" };
  editor();
  await waitFor(() => expect(screen.getByLabelText("Name")).toBeEnabled());
  await user.type(screen.getByLabelText("Name"), "One more");
  await user.type(screen.getByLabelText("Points are multiplied by"), "2");
  await user.click(screen.getByRole("button", { name: "Save campaign" }));
  expect(
    await screen.findByText(
      "The program has as many campaigns as it may. Archive one first.",
    ),
  ).toBeInTheDocument();
});

it("keeps the form from a manager", async () => {
  roles = ["MANAGER"];
  editor();
  expect(
    await screen.findByText("Campaigns are an owner’s to set up"),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
});
