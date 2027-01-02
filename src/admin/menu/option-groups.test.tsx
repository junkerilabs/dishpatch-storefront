import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, it } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import type { Part } from "./menu-rules";
import { OptionGroups } from "./option-groups";

type Choice = {
  id: string;
  name: string;
  priceDelta?: string;
  available?: boolean;
  archived?: boolean;
  spiceLevel?: number;
};
type Group = {
  id: string;
  name: string;
  locationId?: string;
  minChoices: number;
  maxChoices?: number | null;
  choices: Choice[];
  archived?: boolean;
  version: number;
};
let groups: Group[];
let offHere: { choiceId: string; locationId: string; available: boolean }[];
let calls: { what: string; body?: unknown; ifMatch?: string | null }[];
let refuse: string | undefined;

beforeEach(() => {
  calls = [];
  refuse = undefined;
  offHere = [];
  groups = [
    {
      id: "g1",
      name: "Spice",
      minChoices: 1,
      maxChoices: 1,
      choices: [
        { id: "a", name: "Mild", priceDelta: "0.00", available: true },
        { id: "b", name: "Hot", priceDelta: "0.50", available: true },
        { id: "z", name: "Gone", archived: true },
      ],
      version: 5,
    },
    {
      id: "g2",
      name: "Add-ons",
      minChoices: 0,
      maxChoices: null,
      choices: [],
      version: 1,
    },
    {
      id: "g9",
      name: "Old sauces",
      minChoices: 0,
      maxChoices: 2,
      choices: [],
      archived: true,
      version: 2,
    },
    {
      id: "h1",
      name: "Patio sides",
      locationId: "loc",
      minChoices: 0,
      maxChoices: 1,
      choices: [{ id: "p", name: "Slaw", available: true }],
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
    return (calls.at(-1)?.body ?? {}) as Record<string, unknown>;
  };
  const answer = (group: Group, request: Request) => {
    if (refuse) return HttpResponse.json({ code: refuse }, { status: 422 });
    if (request.headers.get("If-Match") !== `"${group.version}"`)
      return HttpResponse.json(
        { code: "PRECONDITION_FAILED" },
        { status: 412 },
      );
    group.version += 1;
    return HttpResponse.json(group);
  };
  const find = (id: unknown) =>
    groups.find((group) => group.id === id) as Group;
  server.use(
    http.get("*/api/v1/menu/modifier-groups", ({ request }) => {
      const of = new URL(request.url).searchParams.get("locationId");
      return HttpResponse.json(
        groups.filter((group) => (group.locationId ?? null) === of),
      );
    }),
    http.get("*/api/v1/menu/modifier-groups/:id/locations", () =>
      HttpResponse.json(offHere),
    ),
    http.post("*/api/v1/menu/modifier-groups", async ({ request }) => {
      const body = await note("create", request);
      groups.push({ ...(body as unknown as Group), id: "new", version: 1 });
      return HttpResponse.json(groups.at(-1), { status: 201 });
    }),
    http.patch(
      "*/api/v1/menu/modifier-groups/:id",
      async ({ request, params }) => {
        const body = await note(`patch ${params.id}`, request);
        const group = find(params.id);
        const done = answer(group, request);
        if (done.status === 200) Object.assign(group, body);
        return done;
      },
    ),
    http.post(
      "*/api/v1/menu/modifier-groups/:id/choices",
      async ({ request, params }) => {
        const body = await note(`add modifier ${params.id}`, request);
        const group = find(params.id);
        const done = answer(group, request);
        if (done.status === 200)
          group.choices.push({
            ...(body as Choice),
            id: "nc",
            available: true,
          });
        return done;
      },
    ),
    http.patch(
      "*/api/v1/menu/modifier-groups/:id/choices/:choice",
      async ({ request, params }) => {
        const body = await note(`patch modifier ${params.choice}`, request);
        const group = find(params.id);
        const done = answer(group, request);
        if (done.status === 200)
          Object.assign(
            group.choices.find(({ id }) => id === params.choice) as Choice,
            body,
          );
        return done;
      },
    ),
    http.post(
      "*/api/v1/menu/modifier-groups/:id/choices/:choice/archive",
      async ({ request, params }) => {
        await note(`remove modifier ${params.choice}`, request);
        const group = find(params.id);
        const done = answer(group, request);
        if (done.status === 200)
          (
            group.choices.find(({ id }) => id === params.choice) as Choice
          ).archived = true;
        return done;
      },
    ),
    http.post(
      "*/api/v1/menu/modifier-groups/:id/:action",
      async ({ request, params }) => {
        await note(`${params.action} ${params.id}`, request);
        const group = find(params.id);
        const done = answer(group, request);
        if (done.status === 200) group.archived = params.action === "archive";
        return done;
      },
    ),
    http.put(
      "*/api/v1/menu/modifier-groups/:id/choices/:choice/locations/:location",
      async ({ request, params }) => {
        const body = await note(
          `sold out ${params.choice} at ${params.location}`,
          request,
        );
        offHere.push({
          choiceId: `${params.choice}`,
          locationId: `${params.location}`,
          available: Boolean(body.available),
        });
        return HttpResponse.json(offHere.at(-1));
      },
    ),
    http.delete(
      "*/api/v1/menu/modifier-groups/:id/choices/:choice/locations/:location",
      ({ params }) => {
        calls.push({
          what: `back on sale ${params.choice} at ${params.location}`,
        });
        offHere = [];
        return new HttpResponse(null, { status: 204 });
      },
    ),
  );
});

const show = async (
  part: Part = "shared",
  mayChange = true,
  view: "groups" | "archived" = "groups",
) => {
  render(
    <Providers>
      <OptionGroups
        part={part}
        view={view}
        locationId="loc"
        locationName="Downtown"
        mayChange={mayChange}
        currency="USD"
      />
    </Providers>,
  );
  await screen.findByRole(view === "groups" ? "region" : "heading", {
    name:
      view === "groups"
        ? part === "shared"
          ? "Spice"
          : "Patio sides"
        : "Archived modifier sets",
  });
};
const spice = () => screen.getByRole("region", { name: "Spice" });
const press = (name: string | RegExp, within_: HTMLElement = document.body) =>
  userEvent.click(within(within_).getByRole("button", { name }));

it("reads each group's rules in plain words, with its live modifiers and extra prices", async () => {
  await show();
  expect(spice()).toHaveTextContent("Required");
  expect(spice()).toHaveTextContent("Choose 1");
  expect(spice()).toHaveTextContent("Mild No extra");
  expect(spice()).toHaveTextContent("Hot +$0.50");
  expect(spice()).not.toHaveTextContent("Gone");
  const extras = screen.getByRole("region", { name: "Add-ons" });
  expect(extras).toHaveTextContent("Optional");
  expect(extras).toHaveTextContent("Choose any");
  expect(extras).toHaveTextContent("No modifiers yet.");
  expect(screen.queryByRole("region", { name: "Old sauces" })).toBeNull();
});

it("makes a group with its first modifiers, for the part on screen", async () => {
  await show();
  await press("Create modifier set");
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("For all locations.");
  await userEvent.type(
    within(dialog).getByLabelText("Name"),
    "Choose your broth",
  );
  await userEvent.clear(within(dialog).getByLabelText("Minimum modifiers"));
  await userEvent.type(within(dialog).getByLabelText("Minimum modifiers"), "1");
  await userEvent.type(within(dialog).getByLabelText("Modifier 1"), "Jhol");
  await userEvent.type(within(dialog).getByLabelText("Modifier 2"), "Clear");
  await userEvent.type(
    within(dialog).getByLabelText("Extra price for modifier 2"),
    "1.5",
  );
  await press("Create modifier set", dialog);
  expect(
    await screen.findByRole("region", { name: "Choose your broth" }),
  ).toBeVisible();
  expect(calls[0]).toMatchObject({
    what: "create",
    body: {
      name: "Choose your broth",
      minChoices: 1,
      maxChoices: 1,
      choices: [
        { name: "Jhol", priceDelta: "0.00" },
        { name: "Clear", priceDelta: "1.50" },
      ],
    },
  });
  expect(calls[0]?.body).not.toHaveProperty("locationId");
});

it("refuses rules that cannot be met, before anything is sent", async () => {
  await show();
  await press(/^Edit modifier set\s*Spice$/);
  const dialog = await screen.findByRole("dialog");
  // It says the change reaches every item that offers the group.
  expect(dialog).toHaveTextContent(
    "Applies to every item with this modifier set, at all locations.",
  );
  await userEvent.clear(within(dialog).getByLabelText("Minimum modifiers"));
  await userEvent.type(within(dialog).getByLabelText("Minimum modifiers"), "3");
  await userEvent.clear(within(dialog).getByLabelText("Maximum modifiers"));
  await userEvent.type(within(dialog).getByLabelText("Maximum modifiers"), "3");
  await press("Save modifier set", dialog);
  expect(
    within(dialog).getByText(
      "The minimum is 3, but the set has 2 modifiers. Add modifiers or lower the minimum.",
    ),
  ).toBeVisible();
  expect(calls).toEqual([]);
  // Rules that can be met are saved with the group's version.
  await userEvent.clear(within(dialog).getByLabelText("Minimum modifiers"));
  await userEvent.type(within(dialog).getByLabelText("Minimum modifiers"), "0");
  await userEvent.clear(within(dialog).getByLabelText("Maximum modifiers"));
  await userEvent.type(within(dialog).getByLabelText("Maximum modifiers"), "2");
  await press("Save modifier set", dialog);
  await waitFor(() => expect(spice()).toHaveTextContent("Up to 2"));
  expect(calls[0]).toEqual({
    what: "patch g1",
    body: { name: "Spice", minChoices: 0, maxChoices: 2 },
    ifMatch: '"5"',
  });
});

it("adds, changes and removes a modifier, and says what the backend refuses", async () => {
  await show();
  await press(/^Add modifier\s*to Spice$/);
  let dialog = await screen.findByRole("dialog");
  await userEvent.type(within(dialog).getByLabelText("Name"), "Fire");
  await userEvent.type(within(dialog).getByLabelText("Extra price"), "lots");
  await press("Add modifier", dialog);
  expect(
    within(dialog).getByText(/Enter an amount, such as 1.50/),
  ).toBeVisible();
  await userEvent.clear(within(dialog).getByLabelText("Extra price"));
  await userEvent.type(within(dialog).getByLabelText("Extra price"), "1");
  await press("Add modifier", dialog);
  await waitFor(() => expect(spice()).toHaveTextContent("Fire +$1.00"));
  expect(calls[0]).toEqual({
    what: "add modifier g1",
    body: { name: "Fire", priceDelta: "1.00" },
    ifMatch: '"5"',
  });

  await press(/^Edit\s*Hot$/);
  dialog = await screen.findByRole("dialog");
  await userEvent.clear(within(dialog).getByLabelText("Extra price"));
  await press("Save modifier", dialog);
  await waitFor(() => expect(spice()).toHaveTextContent("Hot No extra"));
  expect(calls[1]).toEqual({
    what: "patch modifier b",
    body: { name: "Hot", priceDelta: "0.00" },
    ifMatch: '"6"',
  });

  refuse = "MODIFIER_LIMITS_INVALID";
  await press(/^Remove\s*Mild$/);
  dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent(
    "Removes Mild from Spice. This can’t be undone.",
  );
  await press("Remove modifier", dialog);
  expect(
    await within(dialog).findByText(/This leaves too few modifiers/),
  ).toBeVisible();
  refuse = undefined;
  await press("Remove modifier", dialog);
  await waitFor(() => expect(spice()).not.toHaveTextContent("Mild"));
});

it("sets how many chilis a KDS ticket shows for a modifier", async () => {
  groups[0].choices[0].spiceLevel = 0;
  groups[0].choices[1].spiceLevel = 3;
  await show();
  expect(spice()).toHaveTextContent("Hot +$0.50 3 chilis");
  await press(/^Edit\s*Hot$/);
  const dialog = await screen.findByRole("dialog");
  const pick = within(dialog).getByRole("group", { name: "Chilis on KDS" });
  expect(within(pick).getByRole("radio", { name: "3 chilis" })).toBeChecked();
  await userEvent.click(within(pick).getByRole("radio", { name: "2 chilis" }));
  await press("Save modifier", dialog);
  await waitFor(() => expect(spice()).toHaveTextContent("2 chilis"));
  expect(calls[0].body).toEqual({
    name: "Hot",
    priceDelta: "0.50",
    spiceLevel: 2,
  });

  // A new one starts as its name says, which the backend knows.
  await press(/^Add modifier\s*to Spice$/);
  const added = await screen.findByRole("dialog");
  await userEvent.type(within(added).getByLabelText("Name"), "Very hot");
  await press("Add modifier", added);
  await waitFor(() => expect(calls).toHaveLength(2));
  expect(calls[1].body).toEqual({ name: "Very hot", priceDelta: "0.00" });
});

it("asks for no chilis with a backend that has none", async () => {
  await show();
  await press(/^Edit\s*Hot$/);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).queryByRole("radio")).toBeNull();
});

it("marks a modifier sold out everywhere, or at this location only", async () => {
  await show();
  await press(/^Mark as sold out at Downtown\s*for Hot$/);
  await waitFor(() =>
    expect(spice()).toHaveTextContent("Sold out at Downtown"),
  );
  expect(calls[0]).toMatchObject({
    what: "sold out b at loc",
    body: { available: false },
  });
  await userEvent.click(
    await screen.findByRole("button", {
      name: /^Mark as in stock at Downtown\s*for Hot$/,
    }),
  );
  await waitFor(() => expect(calls.at(-1)?.what).toBe("back on sale b at loc"));

  await userEvent.click(
    screen.getByRole("switch", { name: "Mild in stock at all locations" }),
  );
  await waitFor(() =>
    expect(
      screen.getByRole("switch", { name: "Mild in stock at all locations" }),
    ).not.toBeChecked(),
  );
  expect(calls.at(-1)).toMatchObject({
    what: "patch modifier a",
    body: { available: false },
    ifMatch: '"5"',
  });
  // A choice that is off everywhere has no per-location button.
  expect(
    screen.queryByRole("button", { name: /Downtown\s*for Mild$/ }),
  ).toBeNull();
});

it("archives a group after asking and brings one back", async () => {
  await show();
  await press(/^Archive\s*Spice$/);
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent(
    "Removes Spice from every item that has it, at all locations.",
  );
  await press("Archive modifier set", dialog);
  await waitFor(() =>
    expect(screen.queryByRole("region", { name: "Spice" })).toBeNull(),
  );
  expect(calls[0]).toMatchObject({ what: "archive g1", ifMatch: '"5"' });
});

it("lists archived groups with their rules and brings one back", async () => {
  await show("shared", true, "archived");
  expect((await screen.findAllByText("Old sauces"))[0]).toBeVisible();
  expect(screen.getByText("Optional · Up to 2")).toBeVisible();
  await press(/^Restore\s*Old sauces$/);
  await waitFor(() =>
    expect(calls[0]).toMatchObject({ what: "restore g9", ifMatch: '"2"' }),
  );
});

it("shows a location's own groups without the per-location button", async () => {
  await show("own");
  expect(screen.getByRole("region", { name: "Patio sides" })).toHaveTextContent(
    "Up to 1",
  );
  expect(
    screen.queryByRole("button", { name: /sold out at Downtown/i }),
  ).toBeNull();
  expect(screen.getByRole("switch", { name: "Slaw in stock" })).toBeChecked();
  await press("Create modifier set");
  expect(await screen.findByRole("dialog")).toHaveTextContent(
    "For Downtown only.",
  );
});

it("lets a manager mark a shared modifier sold out at their location, and nothing else", async () => {
  await show("shared", false);
  expect(
    screen.queryByRole("button", { name: "Create modifier set" }),
  ).toBeNull();
  expect(screen.queryByRole("button", { name: /^Edit/ })).toBeNull();
  expect(screen.queryByRole("switch")).toBeNull();
  expect(
    screen.getByRole("button", {
      name: /^Mark as sold out at Downtown\s*for Mild$/,
    }),
  ).toBeVisible();
});

it("lets staff pick the same modifier more than once", async () => {
  await show();
  await press(/^Edit modifier set\s*Spice$/);
  const dialog = await screen.findByRole("dialog");
  await userEvent.clear(within(dialog).getByLabelText("Maximum modifiers"));
  await userEvent.type(within(dialog).getByLabelText("Maximum modifiers"), "4");
  await press("Save modifier set", dialog);
  expect(calls).toEqual([]);
  await userEvent.click(
    within(dialog).getByRole("switch", {
      name: "Allow multiple quantities",
    }),
  );
  await press("Save modifier set", dialog);
  await waitFor(() =>
    expect(calls[0]).toMatchObject({
      what: "patch g1",
      body: { maxChoices: 4, repeatable: true },
    }),
  );
});
