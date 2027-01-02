import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, it } from "vitest";
import type { DiningSetupRequest } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { Tables } from "./tables";

let setup: DiningSetupRequest;
let version: number;
let saves: DiningSetupRequest[];

beforeEach(() => {
  setup = {
    tablesOn: true,
    rooms: [
      {
        name: "Dining room",
        tables: [
          { id: "t1", name: "1", seats: 2, shape: "SQUARE", x: 20, y: 20 },
          { id: "t2", name: "2", seats: 4, shape: "ROUND", x: 60, y: 20 },
        ],
      },
      {
        name: "Patio",
        tables: [
          { id: "p1", name: "P1", seats: 4, shape: "ROUND", x: 50, y: 50 },
        ],
      },
    ],
    courses: [{ id: "s", name: "Starters", categoryIds: ["momo"] }],
    service: {
      askGuests: true,
      seats: true,
      courses: true,
      longAfterMinutes: 60,
      tooLongAfterMinutes: 90,
    },
  };
  version = 3;
  saves = [];
  const answer = () =>
    HttpResponse.json(setup, { headers: { ETag: `"${version}"` } });
  server.use(
    http.get("*/api/v1/locations/loc/dining-setup", answer),
    http.put("*/api/v1/locations/loc/dining-setup", async ({ request }) => {
      if (request.headers.get("If-Match") !== `"${version}"`)
        return HttpResponse.json(
          { code: "PRECONDITION_FAILED", status: 412, title: "Changed" },
          {
            status: 412,
            headers: { "Content-Type": "application/problem+json" },
          },
        );
      setup = (await request.json()) as DiningSetupRequest;
      saves.push(setup);
      version += 1;
      return answer();
    }),
    http.get("*/api/v1/locations/loc/table-sittings", () =>
      HttpResponse.json([]),
    ),
    http.get("*/api/v1/orders", () =>
      HttpResponse.json({
        orders: [{ id: "o", table: { id: "t2", name: "2" } }],
      }),
    ),
    http.get("*/api/v1/menu/categories", ({ request }) =>
      HttpResponse.json(
        new URL(request.url).searchParams.has("locationId")
          ? []
          : [
              { id: "momo", name: "Momo" },
              { id: "rice", name: "Rice plates" },
            ],
      ),
    ),
  );
});

const show = async () => {
  const user = userEvent.setup();
  render(
    <Providers>
      <Tables locationId="loc" locationName="Downtown" />
    </Providers>,
  );
  await screen.findByRole("button", { name: "Table 1, 2 seats" });
  return user;
};
const layout = { name: "Save the layout" };

it("changes a table and adds one, and saves both at once", async () => {
  const user = await show();
  expect(screen.getByRole("button", layout)).toBeDisabled();
  const one = screen.getByRole("button", { name: "Table 1, 2 seats" });
  await user.click(one);
  await user.click(screen.getByRole("button", { name: "One seat more" }));
  fireEvent.keyDown(screen.getByRole("button", { name: "Table 1, 3 seats" }), {
    key: "ArrowRight",
  });
  await user.click(
    within(screen.getByRole("group", { name: "Shape" })).getByRole("button", {
      name: "Long",
    }),
  );
  // The shape of table 1, and not a new table.
  expect(saves).toEqual([]);
  const add = screen.getByText("Add a table").parentElement as HTMLElement;
  await user.click(within(add).getByRole("button", { name: "Round" }));
  expect(
    screen.getByRole("button", { name: "Table 3, 4 seats" }),
  ).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getByRole("button", layout));

  await waitFor(() => expect(saves).toHaveLength(1));
  expect(saves[0]?.rooms[0]?.tables).toEqual([
    { id: "t1", name: "1", seats: 3, shape: "RECTANGLE", x: 22, y: 20 },
    { id: "t2", name: "2", seats: 4, shape: "ROUND", x: 60, y: 20 },
    expect.objectContaining({ name: "3", seats: 4, shape: "ROUND" }),
  ]);
  expect(saves[0]?.rooms[0]?.tables[2]).not.toHaveProperty("id");
  expect(saves[0]?.courses).toEqual(setup.courses);
  await waitFor(() =>
    expect(screen.getByRole("button", layout)).toBeDisabled(),
  );
});

it("shows no sizes while the backend keeps none", async () => {
  const user = await show();
  await user.click(screen.getByRole("button", { name: "Table 1, 2 seats" }));
  expect(screen.queryByText("Room size")).toBeNull();
  expect(screen.queryByRole("button", { name: /^Size of table/ })).toBeNull();
});

it("makes tables and the room larger and smaller", async () => {
  const usual = { width: 100, height: 100 };
  setup.rooms = setup.rooms.map((room) => ({
    ...room,
    ...usual,
    tables: room.tables.map((table) => ({ ...table, ...usual })),
  }));
  const user = await show();
  const press = (name: string) =>
    user.click(screen.getByRole("button", { name }));
  await press("Table 1, 2 seats");
  await press("Make the table larger");
  await press("Make the table wider");
  // The same by key at its corner.
  fireEvent.keyDown(screen.getByRole("button", { name: "Size of table 1" }), {
    key: "ArrowDown",
  });
  await press("Table 2, 4 seats");
  await press("Make the table smaller");

  await press("Make the room wider");
  await press("Make the room higher");
  await press("Make the room narrower");
  // Until table 2 stands at its edge.
  for (let times = 0; times < 4; times++) await press("Make the room narrower");
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Table 2 is in the way. Move it first.",
  );
  await press("Save the layout");
  await waitFor(() => expect(saves).toHaveLength(1));
  expect(saves[0]?.rooms[0]).toMatchObject({
    width: 70,
    height: 110,
    tables: [
      { id: "t1", width: 120, height: 120 },
      { id: "t2", width: 90, height: 90 },
    ],
  });
  expect(saves[0]?.rooms[1]).toMatchObject(usual);

  // What another part of the page saves keeps them.
  await user.click(screen.getByRole("switch", { name: "Ask how many guests" }));
  await waitFor(() => expect(saves).toHaveLength(2));
  expect(saves[1]?.rooms).toEqual(saves[0]?.rooms);
});

it("keeps a table where guests sit, and undoes what was removed", async () => {
  const user = await show();
  await user.click(screen.getByRole("button", { name: "Table 2, 4 seats" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Remove" })).toBeDisabled(),
  );
  expect(screen.getByText(/Guests sit here now/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Table 1, 2 seats" }));
  await user.click(screen.getByRole("button", { name: "Remove" }));
  expect(screen.queryByRole("button", { name: "Table 1, 2 seats" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(
    screen.getByRole("button", { name: "Table 1, 2 seats" }),
  ).toBeVisible();
});

it("adds a room, and refuses two tables of one name", async () => {
  const user = await show();
  await user.click(screen.getByRole("button", { name: "Add a room" }));
  const dialog = await screen.findByRole("dialog");
  const name = within(dialog).getByLabelText("Name");
  await user.type(name, "patio");
  await user.click(
    within(dialog).getByRole("button", { name: "Add the room" }),
  );
  expect(within(dialog).getByText("Another room has this name.")).toBeVisible();
  await user.clear(name);
  await user.type(name, "Bar");
  await user.click(
    within(dialog).getByRole("button", { name: "Add the room" }),
  );
  await user.click(
    await screen.findByRole("button", { name: "Table 3, 4 seats" }),
  );
  const field = screen.getByLabelText("Name");
  await user.clear(field);
  await user.type(field, "p1");
  await user.tab();
  await user.click(screen.getByRole("button", layout));
  expect(await screen.findByText(/Two tables are called p1/)).toBeVisible();
  expect(saves).toEqual([]);
});

it("says so when somebody else changed the rooms meanwhile", async () => {
  const user = await show();
  await user.click(screen.getByRole("button", { name: "Table 1, 2 seats" }));
  await user.click(screen.getByRole("button", { name: "One seat more" }));
  setup = { ...setup, rooms: setup.rooms.slice(0, 1) };
  version += 1;
  await user.click(screen.getByRole("button", layout));
  expect(await screen.findByText(/It was changed after/)).toBeVisible();
  await user.click(screen.getByRole("button", layout));
  expect(
    await screen.findByText(/Someone else changed the rooms while you did/),
  ).toBeVisible();
  expect(saves).toEqual([]);
});

it("saves how tables are served, and when they are late", async () => {
  const user = await show();
  await user.click(screen.getByRole("switch", { name: "Ask how many guests" }));
  await waitFor(() => expect(saves.at(-1)?.service?.askGuests).toBe(false));
  const red = screen.getByLabelText("Time turns red after");
  await user.clear(red);
  await user.type(red, "50");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(screen.getByText(/a later time for red/)).toBeVisible();
  await user.clear(red);
  await user.type(red, "120");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(saves.at(-1)?.service).toMatchObject({
      askGuests: false,
      longAfterMinutes: 60,
      tooLongAfterMinutes: 120,
    }),
  );
  await user.click(
    screen.getByRole("switch", { name: "Serve guests at tables" }),
  );
  await waitFor(() => expect(saves.at(-1)?.tablesOn).toBe(false));
});

it("sets the courses and the service charge", async () => {
  const user = await show();
  await user.click(screen.getByRole("button", { name: "Change the courses" }));
  let dialog = await screen.findByRole("dialog");
  await user.click(
    within(dialog).getByRole("button", { name: "Add a course" }),
  );
  await user.type(within(dialog).getByLabelText("Course 2"), "Mains");
  await user.selectOptions(
    await within(dialog).findByLabelText("Rice plates"),
    "Mains",
  );
  await user.click(
    within(dialog).getByRole("button", { name: "Save courses" }),
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(saves.at(-1)?.courses).toEqual([
    { id: "s", name: "Starters", categoryIds: ["momo"] },
    { name: "Mains", categoryIds: ["rice"] },
  ]);

  const charge = screen.getByRole("switch", {
    name: "Service charge for a large group",
  });
  await user.click(charge);
  dialog = await screen.findByRole("dialog");
  await user.click(
    within(dialog).getByRole("button", { name: "Save service charge" }),
  );
  await waitFor(() =>
    expect(saves.at(-1)?.serviceCharge).toEqual({
      percent: "18",
      taxed: false,
      fromGuests: 6,
    }),
  );
  await waitFor(() => expect(charge).toBeChecked());
  await user.click(charge);
  await waitFor(() => expect(saves.at(-1)).not.toHaveProperty("serviceCharge"));
});
