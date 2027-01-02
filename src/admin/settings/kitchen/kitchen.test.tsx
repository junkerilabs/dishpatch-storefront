import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import type {
  DeviceResponse,
  KitchenSetupRequest,
} from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { keyPause } from "../../menu/use-reorder";
import { Devices } from "./devices";
import { Stations } from "./stations";
import { TakeOffApproval } from "./take-off-approval";

const refuse = (status: number, code: string) =>
  HttpResponse.json(
    { code, status, title: code },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

let setup: KitchenSetupRequest;
let version: number;
let latency: number;
let saves: { body: KitchenSetupRequest; version: string | null }[];
let devices: DeviceResponse[];
let deviceLimit: number;
let unpaired: string[];
let unlocked: string[];
let codesFor: unknown[];
let callerId: { on: boolean };

const station = (id: string, categoryIds: string[] = []) => ({
  id,
  name: id,
  color: "#b3261e",
  categoryIds,
  itemIds: [],
});
beforeEach(() => {
  setup = {
    lateYellowMinutes: 10,
    lateRedMinutes: 20,
    stations: [station("Grill", ["mains"]), station("Wok")],
  };
  version = 3;
  latency = 0;
  saves = [];
  unpaired = [];
  unlocked = [];
  codesFor = [];
  callerId = { on: false };
  deviceLimit = 3;
  devices = [
    { id: "till", name: "Front counter", kind: "TILL" },
    { id: "pass", name: "Pass", kind: "KITCHEN" },
  ];
  const etag = () => ({ headers: { ETag: `"${version}"` } });
  server.use(
    http.get("*/api/v1/locations/loc/kitchen-setup", () =>
      HttpResponse.json(setup, etag()),
    ),
    http.put("*/api/v1/locations/loc/kitchen-setup", async ({ request }) => {
      const body = (await request.json()) as KitchenSetupRequest;
      const sent = request.headers.get("If-Match");
      saves.push({ body, version: sent });
      await delay(latency);
      if (sent !== `"${version}"`) return refuse(412, "PRECONDITION_FAILED");
      version += 1;
      setup = {
        ...body,
        stations: body.stations.map((one) => ({
          ...one,
          id: one.id ?? one.name,
        })),
      };
      return HttpResponse.json(setup, etag());
    }),
    http.get("*/api/v1/menu/categories", ({ request }) =>
      HttpResponse.json(
        new URL(request.url).searchParams.has("locationId")
          ? []
          : [
              { id: "mains", name: "Mains" },
              { id: "sides", name: "Sides" },
            ],
      ),
    ),
    http.get("*/api/v1/menu/items", ({ request }) =>
      HttpResponse.json(
        new URL(request.url).searchParams.get("categoryId") === "mains"
          ? [
              { id: "curry", name: "Curry" },
              { id: "burger", name: "Burger" },
            ]
          : [{ id: "chips", name: "Chips" }],
      ),
    ),
    http.get("*/api/v1/admin/locations/loc/devices", () =>
      HttpResponse.json({ content: devices }),
    ),
    http.get("*/api/v1/admin/locations/loc/device-limit", () =>
      HttpResponse.json({ limit: deviceLimit, paired: devices.length }),
    ),
    http.get("*/api/v1/locations/loc/caller-id", () =>
      HttpResponse.json(callerId),
    ),
    http.put("*/api/v1/locations/loc/caller-id", async ({ request }) => {
      callerId = (await request.json()) as typeof callerId;
      return HttpResponse.json(callerId);
    }),
    http.post(
      "*/api/v1/admin/locations/loc/device-pairing-codes",
      async ({ request }) => {
        codesFor.push(await request.json());
        return HttpResponse.json(
          { code: "K7QPM-4MXDT", expiresAt: "2026-12-30T01:15:00Z" },
          { status: 201 },
        );
      },
    ),
    http.delete(
      "*/api/v1/admin/locations/loc/devices/:id/pin-lock",
      ({ params }) => {
        unlocked.push(String(params.id));
        devices = devices.map(({ pinLockedAt, ...one }) => one);
        return new HttpResponse(null, { status: 204 });
      },
    ),
    http.delete("*/api/v1/admin/locations/loc/devices/:id", ({ params }) => {
      const id = String(params.id);
      unpaired.push(id);
      if (!devices.some((one) => one.id === id))
        return refuse(404, "NOT_FOUND");
      devices = devices.filter((one) => one.id !== id);
      return new HttpResponse(null, { status: 204 });
    }),
  );
});

const open = () =>
  render(<Stations locationId="loc" />, {
    wrapper: Providers,
  });
const row = async (name: string) =>
  within(
    (await screen.findByRole("button", { name: `Move ${name}` })).closest(
      "li",
    ) as HTMLElement,
  );

describe("the stations", () => {
  it("says what they are for when there are none", async () => {
    setup.stations = [];
    open();
    expect(await screen.findByText("No stations yet")).toBeVisible();
    expect(screen.queryByText("Items without a station")).toBeNull();
    // Ticket timers count for the one screen too.
    expect(screen.getByLabelText("Yellow timer")).toHaveValue(10);
  });

  it("adds one, with the whole setup and its version sent back", async () => {
    open();
    await userEvent.click(
      await screen.findByRole("button", { name: "Add station" }),
    );
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("Name"), "grill");
    await userEvent.click(dialog.getByRole("button", { name: "Add station" }));
    expect(dialog.getByText("Another station has this name.")).toBeVisible();
    await userEvent.clear(dialog.getByLabelText("Name"));
    await userEvent.type(dialog.getByLabelText("Name"), " Bar ");
    const early = dialog.getByLabelText("Early start for slow items (minutes)");
    await userEvent.type(early, "121");
    await userEvent.click(dialog.getByRole("button", { name: "Add station" }));
    expect(
      dialog.getByText("Enter a whole number from 0 to 120."),
    ).toBeVisible();
    await userEvent.clear(early);
    await userEvent.type(early, "15");
    await userEvent.click(dialog.getByRole("button", { name: "Add station" }));
    expect((await row("Bar")).getByText("No items yet.")).toBeVisible();
    expect(
      (await row("Bar")).getByText("Slow items start 15 min early"),
    ).toBeVisible();
    expect(saves).toEqual([
      {
        version: '"3"',
        body: {
          commentWords: [],
          lateYellowMinutes: 10,
          lateRedMinutes: 20,
          stations: [
            { ...station("Grill", ["mains"]), earlyMinutes: 0 },
            { ...station("Wok"), earlyMinutes: 0 },
            {
              name: "Bar",
              color: "#1b3e8a",
              categoryIds: [],
              itemIds: [],
              earlyMinutes: 15,
            },
          ],
        },
      },
    ]);
  });

  it("keeps what was ticked when someone else saved first, and saves it on their version", async () => {
    open();
    await userEvent.click(
      (await row("Wok")).getByRole("button", { name: /Choose items/ }),
    );
    await userEvent.click(screen.getByRole("checkbox", { name: /Curry/ }));
    // Meanwhile the owner renames the station and gives it the sides.
    setup = {
      ...setup,
      stations: [
        station("Grill", ["mains"]),
        { ...station("Wok", ["sides"]), name: "Hot line" },
      ],
    };
    version = 4;
    const save = screen.getByRole("button", { name: "Save" });
    await userEvent.click(save);
    expect(
      await screen.findByText(/Someone else changed the kitchen/),
    ).toBeVisible();
    expect(
      screen.getByRole("dialog", { name: "Hot line items" }),
    ).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /Curry/ })).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: /All of Sides/ }),
    ).toBeChecked();
    await userEvent.click(save);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(saves[1]).toMatchObject({
      version: '"4"',
      body: {
        stations: [
          { categoryIds: ["mains"] },
          { name: "Hot line", categoryIds: ["sides"], itemIds: ["curry"] },
        ],
      },
    });
  });

  it("says that the station is gone when someone removed it meanwhile", async () => {
    open();
    await userEvent.click(
      (await row("Wok")).getByRole("button", { name: /Choose items/ }),
    );
    setup = { ...setup, stations: [station("Grill", ["mains"])] };
    version = 4;
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText("Someone else removed this station."),
    ).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("gives a category with no station to one", async () => {
    open();
    await userEvent.click(
      await screen.findByRole("combobox", { name: "Station for Sides" }),
    );
    await userEvent.click(await screen.findByRole("option", { name: "Wok" }));
    expect(await screen.findByText("All items have a station.")).toBeVisible();
    expect(saves[0].body.stations[1].categoryIds).toEqual(["sides"]);
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Items without a station" }),
      ).toHaveFocus(),
    );
  });

  it("moves one down and removes one from its menu", async () => {
    open();
    await userEvent.click(
      (await row("Grill")).getByRole("button", { name: /More actions/ }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Move down" }),
    );
    await waitFor(() =>
      expect(setup.stations.map(({ id }) => id)).toEqual(["Wok", "Grill"]),
    );
    await userEvent.click(
      (await row("Grill")).getByRole("button", { name: /More actions/ }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Remove station" }),
    );
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Remove station",
      }),
    );
    await waitFor(() =>
      expect(setup.stations.map(({ id }) => id)).toEqual(["Wok"]),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("button", { name: "Move Grill" })).toBeNull();
    // Its menu is gone, so the keyboard goes to the page's heading.
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Stations" })).toHaveFocus(),
    );
  });

  it("saves two quick changes one after the other, on the version each finds", async () => {
    latency = 400;
    open();
    const move = await screen.findByRole("button", { name: "Move Grill" });
    await waitFor(() => expect(move).toBeEnabled());
    move.focus();
    await userEvent.keyboard("{ArrowDown}");
    // The new order is on its way when the ticket timers are saved.
    await new Promise((done) => setTimeout(done, keyPause));
    const yellow = screen.getByLabelText("Yellow timer");
    await userEvent.clear(yellow);
    await userEvent.type(yellow, "8{Enter}");
    await waitFor(() => expect(saves).toHaveLength(2));
    expect(saves.map((save) => save.version)).toEqual(['"3"', '"4"']);
    expect(saves[1].body).toMatchObject({
      lateYellowMinutes: 8,
      stations: [{ id: "Wok" }, { id: "Grill" }],
    });
    // Answered too, or the slow save lands in the setup of the next test.
    await waitFor(() => expect(version).toBe(5));
  });

  it("saves ticket timers beside the stations as they are now", async () => {
    open();
    const yellow = await screen.findByLabelText("Yellow timer");
    const save = screen.getByRole("button", { name: /^Save\s*ticket timers$/ });
    await userEvent.clear(yellow);
    await userEvent.click(save);
    expect(
      await screen.findByText("Enter a whole number from 1 to 240."),
    ).toBeVisible();
    await userEvent.type(yellow, "25");
    await userEvent.click(save);
    expect(
      await screen.findByText(
        "The red timer must be longer than the yellow timer.",
      ),
    ).toBeVisible();
    await userEvent.clear(yellow);
    await userEvent.type(yellow, "8");
    setup = { ...setup, stations: [station("Bar")] };
    version = 4;
    await userEvent.click(save);
    expect(
      await screen.findByText(/Someone else changed the kitchen/),
    ).toBeVisible();
    expect(yellow).toHaveValue(8);
    await userEvent.click(save);
    expect(await screen.findByText(/^Saved\./)).toBeVisible();
    expect(setup).toMatchObject({
      lateYellowMinutes: 8,
      lateRedMinutes: 20,
      stations: [{ id: "Bar" }],
    });
  });

  it("leaves marking an order ready to staff, where the backend can", async () => {
    const name = "Mark orders ready from the kitchen";
    setup = { ...setup, expoMarksReady: true };
    open();
    const ready = await screen.findByRole("switch", { name });
    expect(ready).toBeChecked();
    await userEvent.click(ready);
    await waitFor(() => expect(ready).not.toBeChecked());
    expect(
      screen.getByText(
        "Completing an order on Expo tells the guest it’s ready.",
      ),
    ).toBeVisible();
    expect(saves).toHaveLength(1);
    expect(setup).toMatchObject({
      expoMarksReady: false,
      stations: [{ id: "Grill" }, { id: "Wok" }],
    });
  });

  it("has no such switch with a backend that always marks them ready", async () => {
    open();
    await screen.findByLabelText("Yellow timer");
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("colors comments by word and all together, beside the stations as they are", async () => {
    open();
    const card = within(
      await screen.findByRole("region", { name: "Comment colors" }),
    );
    const save = card.getByRole("button", { name: /^Save/ });
    expect(save).toBeDisabled();
    await userEvent.selectOptions(
      card.getByLabelText("All comments"),
      "Purple",
    );
    await userEvent.click(card.getByRole("button", { name: /^Add Mild/ }));
    await userEvent.click(card.getByRole("button", { name: "Remove hot" }));
    await userEvent.selectOptions(
      card.getByLabelText("Color of spicy"),
      "Pink",
    );
    // A word counts once, however it is typed.
    const another = card.getByLabelText("New word");
    const add = card.getByRole("button", { name: "Add word" });
    await userEvent.type(another, " MILD ");
    expect(add).toBeDisabled();
    await userEvent.clear(another);
    await userEvent.type(another, "Extra  Crispy");
    await userEvent.selectOptions(card.getByLabelText("Color"), "Teal");
    await userEvent.click(add);
    await userEvent.click(save);

    expect(await card.findByText(/^Saved\./)).toBeVisible();
    expect(setup).toMatchObject({
      commentColor: "PURPLE",
      commentWords: [
        { word: "mild", color: "BLUE" },
        { word: "medium", color: "ORANGE" },
        { word: "spicy", color: "PINK" },
        { word: "extra crispy", color: "TEAL" },
      ],
      stations: [{ id: "Grill" }, { id: "Wok" }],
    });
  });

  it("offers to try again when the kitchen cannot be read", async () => {
    server.use(
      http.get(
        "*/api/v1/locations/loc/kitchen-setup",
        () => refuse(400, "BAD"),
        { once: true },
      ),
    );
    open();
    await userEvent.click(
      await screen.findByRole("button", { name: "Try again" }),
    );
    expect(
      await screen.findByRole("button", { name: "Move Grill" }),
    ).toBeVisible();
  });
});

describe("the devices", () => {
  const list = () =>
    render(<Devices locationId="loc" timeZone="America/New_York" />, {
      wrapper: Providers,
    });

  it("unlocks a POS that wrong PINs locked", async () => {
    devices[0].pinLockedAt = "2026-12-29T23:00:00Z";
    list();
    expect(
      await screen.findByText(/^Locked: too many wrong PINs/),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Unlock Pass" })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Unlock Front counter" }),
    );
    expect(await screen.findByText("Front counter unlocked.")).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByText(/^Locked: too many wrong PINs/)).toBeNull(),
    );
    expect(unlocked).toEqual(["till"]);
    expect(unpaired).toEqual([]);
    expect(screen.getByRole("heading", { name: "Devices" })).toHaveFocus();
  });

  it("says so when a POS could not be unlocked", async () => {
    devices[0].pinLockedAt = "2026-12-29T23:00:00Z";
    server.use(
      http.delete("*/api/v1/admin/locations/loc/devices/:id/pin-lock", () =>
        refuse(403, "FORBIDDEN"),
      ),
    );
    list();
    await userEvent.click(
      await screen.findByRole("button", { name: "Unlock Front counter" }),
    );
    expect(await screen.findByText("Device still locked")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Unlock Front counter" }),
    ).toBeEnabled();
  });

  it("asks before it forgets one, and says what happens to a POS's orders", async () => {
    list();
    await userEvent.click(
      await screen.findByRole("button", { name: "Forget Front counter" }),
    );
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(/Unsent orders stay on it/)).toBeVisible();
    expect(unpaired).toEqual([]);
    await userEvent.click(
      dialog.getByRole("button", { name: "Forget device" }),
    );
    await waitFor(() => expect(screen.queryByText("Front counter")).toBeNull());
    expect(unpaired).toEqual(["till"]);
    expect(screen.getByText("Pass")).toBeVisible();
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Devices" })).toHaveFocus(),
    );
  });

  it("takes one that someone else forgot as done", async () => {
    list();
    await userEvent.click(
      await screen.findByRole("button", { name: "Forget Pass" }),
    );
    devices = devices.filter(({ id }) => id !== "pass");
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Forget device",
      }),
    );
    await waitFor(() => expect(screen.queryByText("Pass")).toBeNull());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("makes a code for a device with a name, and shows it once", async () => {
    list();
    const pair = await screen.findByRole("button", {
      name: "Create device code",
    });
    await userEvent.click(pair);
    const make = screen.getByRole("button", { name: "Create" });
    await userEvent.click(make);
    expect(screen.getByText("Enter a name.")).toBeVisible();
    expect(codesFor).toEqual([]);

    await userEvent.type(screen.getByLabelText("Device name"), " Wok line ");
    await userEvent.click(make);
    const shown = within(
      await screen.findByRole("dialog", {
        name: "Enter this code on Wok line",
      }),
    );
    expect(codesFor).toEqual([{ name: "Wok line", kind: "KITCHEN" }]);
    expect(shown.getByText("K7QPM-4MXDT")).toBeVisible();
    expect(shown.getByText(/Expires at 8:15 PM/)).toBeVisible();
    expect(shown.getByText(window.location.host)).toBeVisible();

    await userEvent.click(shown.getByRole("button", { name: "Done" }));
    expect(screen.queryByText("K7QPM-4MXDT")).toBeNull();
    await waitFor(() => expect(pair).toHaveFocus());
  });

  it("says whom to ask when the location does not pay for a POS", async () => {
    server.use(
      http.post("*/api/v1/admin/locations/loc/device-pairing-codes", () =>
        refuse(409, "EXTRA_NOT_ON"),
      ),
    );
    list();
    await userEvent.click(
      await screen.findByRole("button", { name: "Create device code" }),
    );
    await userEvent.type(screen.getByLabelText("Device name"), "Counter");
    await userEvent.click(screen.getByLabelText("Point of sale"));
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(
      await screen.findByText(
        "This isn’t turned on for this location. Contact Heyord support to turn it on.",
      ),
    ).toBeVisible();
  });

  it("says so when no code could be made", async () => {
    server.use(
      http.post("*/api/v1/admin/locations/loc/device-pairing-codes", () =>
        refuse(429, "RATE_LIMITED"),
      ),
    );
    list();
    await userEvent.click(
      await screen.findByRole("button", { name: "Create device code" }),
    );
    await userEvent.type(screen.getByLabelText("Device name"), "Counter");
    await userEvent.click(screen.getByLabelText("Point of sale"));
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByText("Device code not created")).toBeVisible();
    expect(screen.getByLabelText("Device name")).toHaveValue("Counter");
  });

  it("counts them, and says what to do when no more fit", async () => {
    deviceLimit = 2;
    list();
    expect(await screen.findByText("2 of 2 devices")).toBeVisible();
    expect(screen.getByText(/contact Heyord support/)).toBeVisible();

    await userEvent.click(screen.getByRole("button", { name: "Forget Pass" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Forget device",
      }),
    );
    expect(await screen.findByText("1 of 2 devices")).toBeVisible();
    expect(screen.queryByText(/contact Heyord support/)).toBeNull();
  });

  it("says why no code is made when no more fit", async () => {
    server.use(
      http.post("*/api/v1/admin/locations/loc/device-pairing-codes", () =>
        refuse(409, "DEVICE_LIMIT_REACHED"),
      ),
    );
    list();
    await userEvent.click(
      await screen.findByRole("button", { name: "Create device code" }),
    );
    await userEvent.type(screen.getByLabelText("Device name"), "Counter");
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(
      await screen.findByText(/contact Heyord support to add more/),
    ).toBeVisible();
  });

  it("lets staff take sent dishes off by themselves once the owner says so", async () => {
    const setting = "*/api/v1/admin/locations/loc/take-off-approval";
    server.use(
      http.get(setting, () => HttpResponse.json({ needed: true })),
      http.put(setting, async ({ request }) =>
        HttpResponse.json(await request.json()),
      ),
    );
    render(<TakeOffApproval locationId="loc" />, { wrapper: Providers });
    const needed = await screen.findByRole("switch", {
      name: "Require a manager PIN to remove sent items",
    });
    expect(needed).toBeChecked();
    await userEvent.click(needed);
    expect(
      await screen.findByText("A manager PIN is no longer required."),
    ).toBeVisible();
    expect(needed).not.toBeChecked();
  });

  it("shows callers on the POS once somebody switches it on", async () => {
    list();
    const callers = await screen.findByRole("switch", {
      name: "Caller ID",
    });
    expect(callers).not.toBeChecked();
    await userEvent.click(callers);
    expect(await screen.findByText(/^Caller ID is on/)).toBeVisible();
    expect(callers).toBeChecked();
    expect(callerId).toEqual({ on: true });
    await userEvent.click(callers);
    expect(await screen.findByText(/^Caller ID is off\./)).toBeVisible();
    expect(callerId).toEqual({ on: false });
  });

  it("leaves caller ID as it is when the change is refused", async () => {
    server.use(
      http.put("*/api/v1/locations/loc/caller-id", () =>
        refuse(403, "FORBIDDEN"),
      ),
    );
    list();
    const callers = await screen.findByRole("switch", {
      name: "Caller ID",
    });
    await userEvent.click(callers);
    expect(await screen.findByText("Not saved")).toBeVisible();
    expect(callers).not.toBeChecked();
  });

  it("makes a code for the link to another POS", async () => {
    list();
    await userEvent.click(
      await screen.findByRole("button", { name: "Create device code" }),
    );
    await userEvent.type(screen.getByLabelText("Device name"), "Counter PC");
    expect(
      screen.queryByText(/Doesn’t count toward your device limit/),
    ).toBeNull();
    await userEvent.click(screen.getByLabelText("Other POS link"));
    expect(
      screen.getByText(/Doesn’t count toward your device limit/),
    ).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByText("K7QPM-4MXDT")).toBeVisible();
    expect(codesFor).toEqual([{ name: "Counter PC", kind: "TILL_LINK" }]);
  });

  it("says why there is no second link to another POS", async () => {
    server.use(
      http.post("*/api/v1/admin/locations/loc/device-pairing-codes", () =>
        refuse(409, "PROGRAM_ALREADY_PAIRED"),
      ),
    );
    list();
    await userEvent.click(
      await screen.findByRole("button", { name: "Create device code" }),
    );
    await userEvent.type(screen.getByLabelText("Device name"), "Counter PC");
    await userEvent.click(screen.getByLabelText("Other POS link"));
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(
      await screen.findByText(
        /already has one\. Forget it, then create a new code/,
      ),
    ).toBeVisible();
  });

  it("makes a code for the reader of order emails, and says what forgetting it stops", async () => {
    devices = [{ id: "reader", name: "Emails", kind: "ORDER_READER" }];
    list();
    await userEvent.click(
      await screen.findByRole("button", { name: "Forget Emails" }),
    );
    expect(screen.getByText("Email orders will stop.")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(
      await screen.findByRole("button", { name: "Create device code" }),
    );
    await userEvent.type(screen.getByLabelText("Device name"), "Emails");
    await userEvent.click(screen.getByLabelText("Email orders"));
    expect(screen.getByText(/Choose which ones/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByText("K7QPM-4MXDT")).toBeVisible();
    expect(codesFor).toEqual([{ name: "Emails", kind: "ORDER_READER" }]);
  });

  it("says what forgetting the link stops", async () => {
    devices = [{ id: "link", name: "Counter PC", kind: "TILL_LINK" }];
    list();
    await userEvent.click(
      await screen.findByRole("button", { name: "Forget Counter PC" }),
    );
    expect(
      screen.getByText("Orders from the other POS will stop."),
    ).toBeVisible();
  });

  it("says so when there are no devices", async () => {
    devices = [];
    list();
    expect(await screen.findByText("No devices yet.")).toBeVisible();
  });
});
