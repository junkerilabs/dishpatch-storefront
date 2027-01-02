import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { MenuScreen } from "./menu-screen";

let address = "";
const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/menu",
  useSearchParams: () => new URLSearchParams(address),
  useRouter: () => ({ push, replace: vi.fn() }),
}));
let roles = ["OWNER"];
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => ({
    status: "signedIn",
    profile: { id: "p", roles, managedLocationIds: ["loc"] },
  }),
}));

type Row = {
  id: string;
  name: string;
  categoryId?: string;
  locationId?: string;
  price?: string;
  description?: string;
  archived?: boolean;
  availability?: string;
  version: number;
};
let categories: Row[];
let items: Row[];
let calls: { what: string; body?: unknown; ifMatch?: string | null }[];
let placeSettings: Record<string, unknown>[] = [];
let refuseOrder: boolean;
/** An item whose stock the backend will not change. */
let refuseStock: string | undefined;
const last = () => calls.at(-1)?.body ?? {};

beforeEach(() => {
  address = "";
  refuseStock = undefined;
  roles = ["OWNER"];
  calls = [];
  refuseOrder = false;
  placeSettings = [];
  categories = [
    { id: "c1", name: "Momo", version: 1 },
    { id: "c2", name: "Noodles", version: 4 },
    { id: "c3", name: "Sweets", version: 1 },
    { id: "c9", name: "Winter", archived: true, version: 2 },
    { id: "d1", name: "Patio plates", locationId: "loc", version: 1 },
  ];
  items = [
    {
      id: "i1",
      categoryId: "c1",
      name: "Steamed momo",
      price: "11.50",
      version: 1,
    },
    {
      id: "i2",
      categoryId: "c1",
      name: "Jhol momo",
      price: "12.50",
      description: "Sesame broth",
      version: 7,
    },
    {
      id: "i3",
      categoryId: "c1",
      name: "Chili momo",
      price: "13.00",
      version: 1,
    },
    {
      id: "i4",
      categoryId: "c1",
      name: "Party tray",
      price: "32.00",
      locationId: "loc",
      version: 1,
    },
    {
      id: "i8",
      categoryId: "c1",
      name: "Old momo",
      price: "9.00",
      archived: true,
      version: 3,
    },
    { id: "i5", categoryId: "c2", name: "Thukpa", price: "14.00", version: 1 },
    {
      id: "i9",
      categoryId: "c9",
      name: "Hot toddy",
      price: "8.00",
      archived: true,
      version: 1,
    },
  ];
  const note =
    (what: string) =>
    async ({ request }: { request: Request }) => {
      calls.push({
        what,
        body: await request.json().catch(() => undefined),
        ifMatch: request.headers.get("If-Match"),
      });
    };
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({ content: [{ id: "loc", name: "Downtown" }] }),
    ),
    http.get("*/api/v1/locations/loc", () =>
      HttpResponse.json({
        id: "loc",
        name: "Downtown",
        currency: "USD",
        timeZone: "America/Chicago",
        openNow: false,
        nextOpening: "2099-01-01T16:00:00Z",
      }),
    ),
    // What guests get: an item's own settings, or the location's over them.
    http.get("*/api/v1/locations/loc/menu", () =>
      HttpResponse.json({
        categories: categories
          .filter((row) => !row.archived)
          .map((row) => ({
            id: row.id,
            items: items
              .filter((item) => item.categoryId === row.id && !item.archived)
              .map((item) => ({
                item,
                own: placeSettings.find((one) => one.itemId === item.id),
              }))
              .filter(
                ({ item, own }) =>
                  (own?.availability ?? item.availability) !== "HIDDEN",
              )
              .map(({ item, own }) => ({
                id: item.id,
                price: own?.price ?? item.price,
                available:
                  (own?.availability ?? item.availability) !== "SOLD_OUT",
              })),
          })),
      }),
    ),
    http.get("*/api/v1/menu/modifier-groups", () => HttpResponse.json([])),
    http.get("*/api/v1/menu/items/:id/locations", ({ params }) =>
      HttpResponse.json(
        placeSettings.filter((one) => one.itemId === params.id),
      ),
    ),
    http.put(
      "*/api/v1/menu/items/:id/locations/:place",
      async ({ request, params }) => {
        if (params.id === refuseStock)
          return HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 });
        const body = (await request.json()) as Record<string, unknown>;
        calls.push({ what: `place ${params.id} ${params.place}`, body });
        placeSettings = [
          ...placeSettings.filter((one) => one.itemId !== params.id),
          { ...body, itemId: `${params.id}`, locationId: `${params.place}` },
        ];
        return HttpResponse.json(placeSettings.at(-1));
      },
    ),
    http.delete("*/api/v1/menu/items/:id/locations/:place", ({ params }) => {
      calls.push({ what: `clear ${params.id} ${params.place}` });
      placeSettings = placeSettings.filter((one) => one.itemId !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.put(
      "*/api/v1/menu/items/:id/availability",
      async ({ request, params }) => {
        const body = (await request.json()) as Record<string, unknown>;
        calls.push({
          what: `stock ${params.id}`,
          body,
          ifMatch: request.headers.get("If-Match"),
        });
        const row = items.find(({ id }) => id === params.id) as Row;
        Object.assign(row, body, { version: row.version + 1 });
        return HttpResponse.json(row);
      },
    ),
    http.get("*/api/v1/menu/categories", ({ request }) => {
      const of = new URL(request.url).searchParams.get("locationId");
      return HttpResponse.json(
        categories.filter((row) => (row.locationId ?? null) === of),
      );
    }),
    http.get("*/api/v1/menu/items", ({ request }) => {
      const of = new URL(request.url).searchParams.get("categoryId");
      return HttpResponse.json(items.filter((row) => row.categoryId === of));
    }),
    http.put("*/api/v1/menu/categories/order", async (info) => {
      await note("order categories")(info);
      if (refuseOrder)
        return HttpResponse.json(
          { code: "CATEGORY_ORDER_MISMATCH" },
          { status: 409 },
        );
      const ids = (last() as { categoryIds: string[] }).categoryIds;
      categories.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      return new HttpResponse(null, { status: 204 });
    }),
    http.put("*/api/v1/menu/items/order", async (info) => {
      await note("order items")(info);
      const ids = (last() as { itemIds: string[] }).itemIds;
      items.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      return new HttpResponse(null, { status: 204 });
    }),
    http.post("*/api/v1/menu/categories", async (info) => {
      await note("add category")(info);
      const made = { ...(calls.at(-1)?.body as Row), id: "new", version: 1 };
      categories.push(made);
      return HttpResponse.json(made, { status: 201 });
    }),
    http.post("*/api/v1/menu/items", async (info) => {
      await note("add item")(info);
      const made = { ...(calls.at(-1)?.body as Row), id: "newi", version: 1 };
      items.push(made);
      return HttpResponse.json(made, { status: 201 });
    }),
    http.patch("*/api/v1/menu/categories/:id", async (info) => {
      await note(`edit category ${info.params.id}`)(info);
      const row = categories.find(({ id }) => id === info.params.id) as Row;
      if (calls.at(-1)?.ifMatch !== `"${row.version}"`)
        return HttpResponse.json(
          { code: "PRECONDITION_FAILED" },
          { status: 412 },
        );
      Object.assign(row, calls.at(-1)?.body, { version: row.version + 1 });
      return HttpResponse.json(row);
    }),
    http.patch("*/api/v1/menu/items/:id", async (info) => {
      await note(`edit item ${info.params.id}`)(info);
      const row = items.find(({ id }) => id === info.params.id) as Row;
      Object.assign(row, calls.at(-1)?.body, { version: row.version + 1 });
      return HttpResponse.json(row);
    }),
    http.post("*/api/v1/menu/:kind/:id/:action", async (info) => {
      const { kind, id, action } = info.params;
      await note(`${action} ${kind} ${id}`)(info);
      const row = (kind === "items" ? items : categories).find(
        (one) => one.id === id,
      ) as Row;
      row.archived = action === "archive";
      row.version += 1;
      return HttpResponse.json(row);
    }),
  );
});

const show = async () => {
  render(
    <Providers>
      <MenuScreen />
    </Providers>,
  );
  await screen.findByRole("heading", { name: "Momo" });
  await screen.findAllByText("Steamed momo");
};
const startMoving = () =>
  userEvent.click(screen.getByRole("button", { name: "Reorder" }));
const more = async (name: string, action: string) => {
  await userEvent.click(
    screen.getByRole("button", { name: `More for ${name}` }),
  );
  await userEvent.click(await screen.findByRole("menuitem", { name: action }));
};
const names = (region: HTMLElement) =>
  within(region)
    .getAllByRole("button", { name: /^Move / })
    .map((button) => button.getAttribute("aria-label")?.replace("Move ", ""));
const categoryCard = () => screen.getByRole("region", { name: "Categories" });
const itemCard = () => screen.getByRole("region", { name: "Items in Momo" });

it("shows the shared menu with its counts", async () => {
  await show();
  const list = within(categoryCard());
  expect(
    await list.findByRole("button", { name: "All items, 5 items" }),
  ).toBeVisible();
  expect(list.getByRole("button", { name: "Momo, 4 items" })).toHaveAttribute(
    "aria-current",
    "true",
  );
  expect(list.queryByRole("button", { name: /^Sold out/ })).toBeNull();
  await startMoving();
  expect(names(categoryCard())).toEqual(["Momo", "Noodles", "Sweets"]);
  expect(names(itemCard())).toEqual([
    "Steamed momo",
    "Jhol momo",
    "Chili momo",
    "Party tray",
  ]);
  expect(within(itemCard()).getByText("$11.50")).toBeVisible();
  // An item one location has for itself, inside a shared category.
  expect(within(itemCard()).getByText("Downtown only")).toBeVisible();
  expect(screen.getByRole("link", { name: /Preview/ })).toHaveAttribute(
    "href",
    "/menu",
  );
});

it("moves an item with the arrow keys and saves the whole order once", async () => {
  await show();
  await startMoving();
  const handle = screen.getByRole("button", { name: "Move Chili momo" });
  handle.focus();
  await userEvent.keyboard("{ArrowUp}{ArrowUp}");
  expect(names(itemCard())).toEqual([
    "Chili momo",
    "Steamed momo",
    "Jhol momo",
    "Party tray",
  ]);
  expect(screen.getByRole("button", { name: "Move Chili momo" })).toHaveFocus();
  expect(screen.getByText(/Chili momo moved to 1 of 4\./)).toBeInTheDocument();
  await waitFor(() => expect(calls).toHaveLength(1), { timeout: 3000 });
  expect(calls[0]).toMatchObject({
    what: "order items",
    body: { categoryId: "c1", itemIds: ["i3", "i1", "i2", "i4"] },
  });
  // Nothing more is sent, and the saved order stays on screen.
  await new Promise((done) => setTimeout(done, 800));
  expect(calls).toHaveLength(1);
  expect(names(itemCard())[0]).toBe("Chili momo");
});

it("moves a category to the end with End, for the shared menu", async () => {
  await show();
  await startMoving();
  screen.getByRole("button", { name: "Move Momo" }).focus();
  await userEvent.keyboard("{End}");
  expect(names(categoryCard())).toEqual(["Noodles", "Sweets", "Momo"]);
  await waitFor(() => expect(calls).toHaveLength(1), { timeout: 3000 });
  // The category that was open stays open.
  expect(itemCard()).toBeVisible();
  expect(calls[0]).toEqual({
    what: "order categories",
    body: { categoryIds: ["c2", "c3", "c1"] },
    ifMatch: null,
  });
});

it("moves an item by dragging its handle", async () => {
  await show();
  await startMoving();
  const rows = within(itemCard()).getAllByRole("listitem");
  rows.forEach((row, index) => {
    row.getBoundingClientRect = () =>
      ({ top: index * 60, bottom: index * 60 + 60 }) as DOMRect;
  });
  const handle = screen.getByRole("button", { name: "Move Steamed momo" });
  fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientY: 10 });
  fireEvent.pointerMove(handle, { pointerId: 1, clientY: 130 });
  expect(names(itemCard())).toEqual([
    "Jhol momo",
    "Chili momo",
    "Steamed momo",
    "Party tray",
  ]);
  fireEvent.pointerUp(
    screen.getByRole("button", { name: "Move Steamed momo" }),
    { pointerId: 1 },
  );
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(calls[0]?.body).toEqual({
    categoryId: "c1",
    itemIds: ["i2", "i3", "i1", "i4"],
  });
});

it("puts the list back and says why when the order is refused", async () => {
  refuseOrder = true;
  await show();
  await startMoving();
  screen.getByRole("button", { name: "Move Momo" }).focus();
  await userEvent.keyboard("{ArrowDown}");
  expect(
    await screen.findByText(
      /The menu changed while you were moving this/,
      undefined,
      { timeout: 3000 },
    ),
  ).toBeVisible();
  await waitFor(() =>
    expect(names(categoryCard())).toEqual(["Momo", "Noodles", "Sweets"]),
  );
});

it("adds a category to the shared menu and offers to add an item to it", async () => {
  await show();
  await userEvent.click(
    screen.getByRole("button", { name: "Create category" }),
  );
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("all locations")).toBeVisible();
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Create category" }),
  );
  expect(within(dialog).getByText("Enter a name.")).toBeVisible();
  await userEvent.type(within(dialog).getByLabelText("Name"), "Drinks");
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Create category" }),
  );
  await screen.findByRole("heading", { name: "Drinks" });
  expect(calls[0]).toMatchObject({
    what: "add category",
    body: { name: "Drinks", description: "" },
  });
  expect(calls[0]?.body).not.toHaveProperty("locationId");

  // The item editor opens for the category on screen, in this part.
  expect(screen.getByRole("link", { name: "Create item" })).toHaveAttribute(
    "href",
    "/admin/menu/items/new?location=loc&category=new&part=shared",
  );
});

it("renames a category with its version, and loads the newer one after a refusal", async () => {
  await show();
  await userEvent.click(screen.getByRole("button", { name: "Edit category" }));
  const dialog = await screen.findByRole("dialog");
  // Someone else saves first.
  (categories[0] as Row).version = 2;
  await userEvent.clear(within(dialog).getByLabelText("Name"));
  await userEvent.type(within(dialog).getByLabelText("Name"), "Dumplings");
  await userEvent.click(within(dialog).getByRole("radio", { name: "Flame" }));
  await userEvent.click(within(dialog).getByRole("radio", { name: "Orange" }));
  await userEvent.click(within(dialog).getByRole("radio", { name: "Longer" }));
  expect(
    within(dialog).getByRole("img", { name: "Takes longer" }),
  ).toBeVisible();
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Save category" }),
  );
  expect(
    await within(dialog).findByText(/Someone else changed this/),
  ).toBeVisible();
  expect(calls[0]?.ifMatch).toBe('"1"');
  await waitFor(async () => {
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save category" }),
    );
    expect(calls.at(-1)?.ifMatch).toBe('"2"');
  });
  expect(calls.at(-1)?.body).toMatchObject({
    kitchenIcon: "FLAME",
    kitchenColor: "ORANGE",
    kitchenSlow: true,
  });
  expect(
    await screen.findByRole("heading", { name: "Dumplings" }),
  ).toBeVisible();
});

it("archives an item after asking, then brings it back from the archive", async () => {
  await show();
  await more("Jhol momo", "Archive");
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent(
    "Removes Jhol momo from the menu at all locations. You can restore it later.",
  );
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Archive item" }),
  );
  await waitFor(() =>
    expect(within(itemCard()).queryByText("Jhol momo")).toBeNull(),
  );
  expect(calls[0]).toMatchObject({ what: "archive items i2", ifMatch: '"7"' });

  await userEvent.click(screen.getByRole("button", { name: "Archived" }));
  const gone = screen.getByRole("region", { name: "Archived items" });
  expect(within(gone).getAllByText("Old momo")[0]).toBeVisible();
  // Its category is archived too, so it cannot come back on its own.
  expect(
    within(gone).getByRole("button", { name: /^Restore\s*Hot toddy$/ }),
  ).toBeDisabled();
  await userEvent.click(
    within(gone).getByRole("button", { name: /^Restore\s*Jhol momo$/ }),
  );
  await waitFor(() =>
    expect(within(gone).queryAllByText("Jhol momo")).toHaveLength(0),
  );
  expect(calls[1]).toMatchObject({ what: "restore items i2", ifMatch: '"8"' });

  await userEvent.click(
    screen.getByRole("button", { name: /^Restore\s*Winter$/ }),
  );
  await waitFor(() =>
    expect(calls.at(-1)).toMatchObject({
      what: "restore categories c9",
      ifMatch: '"2"',
    }),
  );
});

it("searches the whole menu and stops moving while it does", async () => {
  await show();
  await screen.findByRole("button", { name: "All items, 5 items" });
  await userEvent.type(
    screen.getByRole("searchbox", { name: "Search menu" }),
    "thuk",
  );
  const results = await screen.findByRole("region", { name: "Search results" });
  expect(within(results).getAllByText("Thukpa")[0]).toBeVisible();
  expect(within(results).getByText("In Noodles")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Reorder" })).toBeNull();
});

it("shows a location's own menu and adds items to that part", async () => {
  await show();
  await userEvent.click(screen.getByRole("button", { name: "Downtown only" }));
  await screen.findByRole("heading", { name: "Patio plates" });
  expect(screen.getByRole("link", { name: "Create item" })).toHaveAttribute(
    "href",
    "/admin/menu/items/new?location=loc&category=d1&part=own",
  );
});

it("opens on the location's own menu when the shared one is empty", async () => {
  categories = categories.filter((row) => row.locationId || row.archived);
  render(<MenuScreen />, { wrapper: Providers });
  await screen.findByRole("heading", { name: "Patio plates" });
  const shared = screen.getByRole("button", { name: "All locations" });
  const own = screen.getByRole("button", { name: "Downtown only" });
  expect(own).toHaveAttribute("aria-pressed", "true");
  // The shared one is still a press away, and stays open.
  await userEvent.click(shared);
  await screen.findByText("No categories yet.");
  expect(shared).toHaveAttribute("aria-pressed", "true");
});

it("opens on the shared menu when neither has anything", async () => {
  categories = [];
  render(<MenuScreen />, { wrapper: Providers });
  await screen.findByText("No categories yet.");
  expect(screen.getByRole("button", { name: "All locations" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

it("lets a manager read the shared menu but not change it", async () => {
  roles = ["MANAGER"];
  await show();
  expect(screen.getByText(/Only an owner can edit the menu/)).toBeVisible();
  expect(screen.queryByRole("button", { name: /^Move / })).toBeNull();
  expect(screen.queryByRole("link", { name: "Create item" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Create category" })).toBeNull();
  expect(screen.queryByRole("button", { name: /^More for / })).toBeNull();
  expect(screen.queryByRole("button", { name: "Reorder" })).toBeNull();
  // The item still opens, to be read.
  expect(screen.getByRole("link", { name: "Steamed momo" })).toHaveAttribute(
    "href",
    "/admin/menu/items/i1?location=loc&category=c1",
  );
  await userEvent.click(screen.getByRole("button", { name: "Downtown only" }));
  expect(
    await screen.findByRole("button", { name: "Create category" }),
  ).toBeVisible();
});

it("marks an item sold out at this location from the list, and undoes it in one press", async () => {
  await show();
  const stock = () =>
    screen.getByRole("switch", { name: "Jhol momo in stock at Downtown" });
  expect(stock()).toBeChecked();
  await userEvent.click(stock());
  await waitFor(() => expect(stock()).not.toBeChecked());
  // Until the location next opens, and only for this location.
  expect(calls[0]).toEqual({
    what: "place i2 loc",
    body: {
      availability: "SOLD_OUT",
      soldOutUntil: "2099-01-01T16:00:00.000Z",
    },
  });
  expect(
    within(itemCard()).getByText(/^Sold out until .* at Downtown$/),
  ).toBeVisible();
  await userEvent.click(stock());
  await waitFor(() => expect(stock()).toBeChecked());
  expect(calls[1]).toEqual({ what: "clear i2 loc" });
});

it("keeps a location's own price when its stock changes, and marks it", async () => {
  placeSettings = [{ itemId: "i1", locationId: "loc", price: "12.00" }];
  await show();
  expect(await within(itemCard()).findByText("$12.00")).toBeVisible();
  expect(within(itemCard()).getByText("Downtown price")).toBeVisible();
  const stock = () =>
    screen.getByRole("switch", { name: "Steamed momo in stock at Downtown" });
  await userEvent.click(stock());
  await waitFor(() => expect(stock()).not.toBeChecked());
  expect(calls[0]?.body).toMatchObject({
    price: "12.00",
    availability: "SOLD_OUT",
  });
  await userEvent.click(stock());
  await waitFor(() => expect(stock()).toBeChecked());
  expect(calls[1]).toEqual({ what: "place i1 loc", body: { price: "12.00" } });
});

it("switches a location's own item itself, with its version", async () => {
  await show();
  await userEvent.click(
    screen.getByRole("switch", { name: "Party tray in stock at Downtown" }),
  );
  await waitFor(() =>
    expect(calls[0]).toMatchObject({
      what: "stock i4",
      body: {
        availability: "SOLD_OUT",
        soldOutUntil: "2099-01-01T16:00:00.000Z",
      },
      ifMatch: '"1"',
    }),
  );
});

it("lets a manager switch stock for their location on the shared menu", async () => {
  roles = ["MANAGER"];
  await show();
  await userEvent.click(
    screen.getByRole("switch", { name: "Chili momo in stock at Downtown" }),
  );
  await waitFor(() => expect(calls[0]?.what).toBe("place i3 loc"));
});

const tick = (name: string) =>
  userEvent.click(screen.getByRole("checkbox", { name }));
const chosen = () => screen.getByRole("region", { name: "Selected items" });

it("sells out several dishes in one press, across categories", async () => {
  placeSettings = [{ itemId: "i5", locationId: "loc", price: "15.00" }];
  await show();
  expect(screen.queryByRole("region", { name: "Selected items" })).toBeNull();
  await tick("Select Jhol momo");
  await userEvent.click(screen.getByRole("button", { name: /^All items/ }));
  await tick("Select Thukpa");
  await tick("Select Party tray");
  expect(within(chosen()).getByText("3 selected")).toBeVisible();
  await userEvent.click(
    within(chosen()).getByRole("button", { name: "Sold out today" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("region", { name: "Selected items" })).toBeNull(),
  );
  const soldOut = {
    availability: "SOLD_OUT",
    soldOutUntil: "2099-01-01T16:00:00.000Z",
  };
  expect(calls).toHaveLength(3);
  expect(calls).toContainEqual({ what: "place i2 loc", body: soldOut });
  // The location's own price is kept.
  expect(calls).toContainEqual({
    what: "place i5 loc",
    body: { ...soldOut, price: "15.00" },
  });
  // A dish only this location has is changed itself.
  expect(calls).toContainEqual(
    expect.objectContaining({ what: "stock i4", body: soldOut }),
  );

  // All three are in one list, and come back together.
  await userEvent.click(
    await screen.findByRole("button", { name: "Sold out, 3 items" }),
  );
  calls = [];
  await tick("Select all: Sold out");
  await userEvent.click(
    within(chosen()).getByRole("button", { name: "In stock" }),
  );
  expect(await screen.findByText("Nothing is sold out.")).toBeVisible();
  expect(calls.map(({ what }) => what).sort()).toEqual([
    "clear i2 loc",
    "place i5 loc",
    "stock i4",
  ]);
});

it("keeps ticked what could not be changed, and says which", async () => {
  refuseStock = "i3";
  await show();
  await tick("Select all: Momo");
  expect(within(chosen()).getByText("4 selected")).toBeVisible();
  await userEvent.click(
    within(chosen()).getByRole("button", { name: "Sold out today" }),
  );
  expect(await screen.findByText(/^Chili momo: /)).toBeVisible();
  expect(within(chosen()).getByText("1 selected")).toBeVisible();
  expect(
    screen.getByRole("checkbox", { name: "Select Chili momo" }),
  ).toBeChecked();
});

it("leaves a hidden dish out of a press for all", async () => {
  (items[1] as Row).availability = "HIDDEN";
  await show();
  await waitFor(() =>
    expect(
      screen.getByRole("checkbox", { name: "Select Jhol momo" }),
    ).toBeDisabled(),
  );
  await tick("Select all: Momo");
  expect(within(chosen()).getByText("3 selected")).toBeVisible();
});

it("opens on the sold-out dishes when a link asks for them", async () => {
  address = "view=sold-out";
  placeSettings = [
    { itemId: "i5", locationId: "loc", availability: "SOLD_OUT" },
  ];
  render(<MenuScreen />, { wrapper: Providers });
  const list = await screen.findByRole("region", { name: "Sold out" });
  expect(await within(list).findByText("Thukpa")).toBeVisible();
  expect(within(list).getByText("In Noodles")).toBeVisible();
  expect(within(list).queryByText("Steamed momo")).toBeNull();
});

it("opens a dish's editor from its menu", async () => {
  await show();
  await more("Jhol momo", "Edit");
  expect(push).toHaveBeenCalledWith(
    "/admin/menu/items/i2?location=loc&category=c1",
  );
});
