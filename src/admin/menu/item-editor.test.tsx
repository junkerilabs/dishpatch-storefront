import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { readPreviewDish } from "@/storefront/menu/dish-preview";
import { ItemEditor } from "./item-editor";

const address = { search: "location=loc&category=c1" };
const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/menu/items/x",
  useSearchParams: () => new URLSearchParams(address.search),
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

type Row = Record<string, unknown> & { id: string; version: number };
let items: Row[];
let calls: { what: string; body?: unknown; ifMatch?: string | null }[];
let onMenu: { id: string; modifierGroupIds?: string[] }[];
let signStatus: number;
let storageStatus: number;
let placeSettings: Record<string, unknown>[] = [];
let stale: boolean;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "PUT",
  "Access-Control-Allow-Headers": "content-type",
};

// The test page loads no pictures, so this one says at once how large it is.
let picked = { width: 800, height: 600 };
class PickedImage {
  onload?: () => void;
  naturalWidth = picked.width;
  naturalHeight = picked.height;
  set src(_: string) {
    queueMicrotask(() => this.onload?.());
  }
}

beforeEach(() => {
  roles = ["OWNER"];
  address.search = "location=loc&category=c1";
  push.mockClear();
  calls = [];
  signStatus = 200;
  storageStatus = 200;
  stale = false;
  placeSettings = [];
  items = [
    {
      id: "i1",
      categoryId: "c1",
      name: "Jhol momo",
      description: "Sesame broth",
      price: "12.50",
      tags: ["Halal"],
      version: 3,
    },
    {
      id: "i2",
      categoryId: "c1",
      name: "Chili momo",
      price: "13.00",
      tags: ["Spicy", "Halal"],
      version: 1,
    },
    {
      id: "i3",
      categoryId: "c2",
      name: "Thukpa",
      price: "14.00",
      tags: ["Spicy"],
      version: 1,
    },
  ];
  onMenu = [{ id: "i1", modifierGroupIds: ["g1"] }];
  picked = { width: 800, height: 600 };
  vi.stubGlobal("Image", PickedImage);
  URL.createObjectURL = vi.fn(() => "blob:picked");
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
  const versioned = (row: Row, request: Request) =>
    !stale && request.headers.get("If-Match") === `"${row.version}"`;
  const refused = () =>
    HttpResponse.json({ code: "PRECONDITION_FAILED" }, { status: 412 });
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
    http.get("*/api/v1/locations/loc/menu", () =>
      HttpResponse.json({ categories: [{ id: "c1", items: onMenu }] }),
    ),
    http.get("*/api/v1/menu/categories", ({ request }) =>
      HttpResponse.json(
        new URL(request.url).searchParams.get("locationId")
          ? [{ id: "d1", name: "Patio plates", locationId: "loc", version: 1 }]
          : [
              { id: "c1", name: "Momo", version: 1 },
              { id: "c2", name: "Noodles", version: 1 },
              { id: "c9", name: "Winter", archived: true, version: 1 },
            ],
      ),
    ),
    http.get("*/api/v1/menu/items", ({ request }) => {
      const of = new URL(request.url).searchParams.get("categoryId");
      return HttpResponse.json(items.filter((row) => row.categoryId === of));
    }),
    http.get("*/api/v1/menu/modifier-groups", ({ request }) =>
      HttpResponse.json(
        new URL(request.url).searchParams.get("locationId")
          ? []
          : [
              {
                id: "g1",
                name: "How would you like them?",
                minChoices: 1,
                maxChoices: 1,
                choices: [
                  { id: "a", name: "Steamed" },
                  { id: "b", name: "Fried" },
                ],
                version: 1,
              },
              {
                id: "g2",
                name: "Extras",
                minChoices: 0,
                maxChoices: 3,
                choices: [{ id: "c", name: "Achar" }],
                version: 1,
              },
              { id: "g3", name: "Old group", archived: true, version: 1 },
            ],
      ),
    ),
    http.get("*/api/v1/menu/items/:id/locations", ({ params }) =>
      HttpResponse.json(
        placeSettings.filter((one) => one.itemId === params.id),
      ),
    ),
    http.put(
      "*/api/v1/menu/items/:id/locations/:place",
      async ({ request, params }) => {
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
        const body = await note(`stock ${params.id}`, request);
        const row = items.find(({ id }) => id === params.id) as Row;
        if (!versioned(row, request)) return refused();
        Object.assign(row, body, { version: row.version + 1 });
        return HttpResponse.json(row);
      },
    ),
    http.post("*/api/v1/menu/items", async ({ request }) => {
      const body = await note("create", request);
      const made = { ...body, id: "new", version: 1 } as Row;
      items.push(made);
      return HttpResponse.json(made, { status: 201 });
    }),
    http.patch("*/api/v1/menu/items/:id", async ({ request, params }) => {
      const body = await note(`patch ${params.id}`, request);
      const row = items.find(({ id }) => id === params.id) as Row;
      if (!versioned(row, request)) return refused();
      Object.assign(row, body, { version: row.version + 1 });
      return HttpResponse.json(row);
    }),
    http.put(
      "*/api/v1/menu/items/:id/modifier-groups",
      async ({ request, params }) => {
        await note(`groups ${params.id}`, request);
        const row = items.find(({ id }) => id === params.id) as Row;
        if (!versioned(row, request)) return refused();
        row.version += 1;
        return HttpResponse.json(row);
      },
    ),
    http.post(
      "*/api/v1/menu/items/:id/image-uploads",
      async ({ request, params }) => {
        await note(`sign ${params.id}`, request);
        if (signStatus !== 200)
          return HttpResponse.json(
            {
              code:
                signStatus === 503 ? "MEDIA_NOT_CONFIGURED" : "INVALID_IMAGE",
            },
            { status: signStatus },
          );
        return HttpResponse.json({
          uploadUrl: "https://storage.example/t/one",
          publicId: "t/one",
          contentType: "image/png",
        });
      },
    ),
    // The storage is another site: the browser asks it first, as a real one does.
    http.options(
      "https://storage.example/t/one",
      () => new HttpResponse(null, { status: 204, headers: cors }),
    ),
    http.put("https://storage.example/t/one", ({ request }) => {
      calls.push({ what: `storage ${request.headers.get("Content-Type")}` });
      return new HttpResponse(null, { status: storageStatus, headers: cors });
    }),
    http.put("*/api/v1/menu/items/:id/image", async ({ request, params }) => {
      await note(`image ${params.id}`, request);
      const row = items.find(({ id }) => id === params.id) as Row;
      if (!versioned(row, request)) return refused();
      Object.assign(row, {
        imageUrl: "https://pictures.example/t/one",
        version: row.version + 1,
      });
      return HttpResponse.json(row);
    }),
    http.post(
      "*/api/v1/menu/items/:id/archive",
      async ({ request, params }) => {
        await note(`archive ${params.id}`, request);
        const row = items.find(({ id }) => id === params.id) as Row;
        Object.assign(row, { archived: true, version: row.version + 1 });
        return HttpResponse.json(row);
      },
    ),
  );
});

const show = async (itemId?: string) => {
  render(
    <Providers>
      <ItemEditor itemId={itemId} uploadOrigin="https://storage.example" />
    </Providers>,
  );
  await screen.findByLabelText("Name");
};
const what = () => calls.map((call) => call.what);
const png = () =>
  new File([new Uint8Array(64)], "momo.png", { type: "image/png" });
const save = () =>
  userEvent.click(screen.getByRole("button", { name: "Save item" }));

it("adds a dish, then sends its photo: the dish is saved first", async () => {
  await show();
  expect(screen.getByRole("heading", { name: "New item" })).toBeVisible();
  await userEvent.type(screen.getByLabelText("Name"), "Aloo chop");
  await userEvent.type(screen.getByLabelText("Price"), "6.5");
  expect(screen.getByLabelText("Category")).toHaveValue("c1");
  // Only this part's live categories can be chosen.
  expect(
    within(screen.getByLabelText("Category"))
      .getAllByRole("option")
      .map((o) => o.textContent),
  ).toEqual(["Choose a category", "Momo", "Noodles"]);
  // Labels other items use are offered, most used first.
  await userEvent.click(screen.getByRole("button", { name: "Spicy" }));
  await userEvent.type(screen.getByLabelText("Labels"), "Vegan{Enter}");
  await userEvent.upload(screen.getByLabelText("Photo file"), png());
  expect(await screen.findByText("Sent when the item is saved.")).toBeVisible();
  expect(calls).toEqual([]);
  await save();
  expect(await screen.findByText("Saved. Guests see it now.")).toBeVisible();
  expect(what()).toEqual([
    "create",
    "sign new",
    "storage image/png",
    "image new",
  ]);
  expect(calls[0]?.body).toEqual({
    categoryId: "c1",
    name: "Aloo chop",
    price: "6.50",
    tags: ["Spicy", "Vegan"],
  });
  expect(calls[1]?.body).toEqual({ contentType: "image/png", bytes: 64 });
  expect(calls[3]).toMatchObject({
    body: { publicId: "t/one" },
    ifMatch: '"1"',
  });
});

it("keeps the dish when its photo fails, and does not add it twice", async () => {
  storageStatus = 403;
  await show();
  await userEvent.type(screen.getByLabelText("Name"), "Aloo chop");
  await userEvent.type(screen.getByLabelText("Price"), "6.50");
  await userEvent.upload(screen.getByLabelText("Photo file"), png());
  await save();
  expect(
    await screen.findByText(
      "The dish is saved. Its photo was not; you can send it again.",
    ),
  ).toBeVisible();
  expect(
    screen.getByText(/could not be sent to the picture storage/),
  ).toBeVisible();
  expect(what()).toEqual(["create", "sign new", "storage image/png"]);
  // It is now the saved dish: saving again changes it instead of adding one.
  await userEvent.type(screen.getByLabelText("Name"), " (4)");
  storageStatus = 200;
  await save();
  // The photo that was waiting goes with it this time.
  await waitFor(() => expect(what()).toContain("image new"));
  expect(what()).toContain("patch new");
  expect(await screen.findByText("Saved. Guests see it now.")).toBeVisible();
  expect(what().filter((one) => one === "create")).toHaveLength(1);
});

it("says photos are not available when the site has no picture storage", async () => {
  signStatus = 503;
  await show("i1");
  await userEvent.upload(screen.getByLabelText("Photo file"), png());
  expect(
    await screen.findByText(/Photos are not available on this site yet/),
  ).toBeVisible();
  expect(screen.getByRole("button", { name: "Add a photo" })).toBeDisabled();
  expect(what()).toEqual(["sign i1"]);
});

it.each([
  [
    "a GIF",
    () => new File(["x"], "a.gif", { type: "image/gif" }),
    "Use a JPG, PNG or WebP picture.",
  ],
  [
    "more than 10 MB",
    () => {
      const file = png();
      Object.defineProperty(file, "size", { value: 10 * 1024 * 1024 + 1 });
      return file;
    },
    "This picture is over 10 MB. Use a smaller one.",
  ],
])("refuses %s before anything is sent", async (_name, file, words) => {
  await show("i1");
  await userEvent.upload(screen.getByLabelText("Photo file"), file(), {
    applyAccept: false,
  });
  expect(await screen.findByText(words)).toBeVisible();
  expect(calls).toEqual([]);
});

it("refuses a picture over 10,000 pixels, and one the backend turns down", async () => {
  await show("i1");
  picked = { width: 12_000, height: 10 };
  await userEvent.upload(screen.getByLabelText("Photo file"), png());
  expect(await screen.findByText(/over 10,000 pixels on a side/)).toBeVisible();
  expect(calls).toEqual([]);
  picked = { width: 800, height: 600 };
  signStatus = 422;
  await userEvent.upload(screen.getByLabelText("Photo file"), png());
  expect(await screen.findByText(/The picture was not accepted/)).toBeVisible();
});

it("changes a photo at once, with the item's version", async () => {
  await show("i1");
  await userEvent.upload(screen.getByLabelText("Photo file"), png());
  expect(
    await screen.findByRole("button", { name: "Change photo" }),
  ).toBeVisible();
  expect(what()).toEqual(["sign i1", "storage image/png", "image i1"]);
  expect(calls[2]?.ifMatch).toBe('"3"');
  expect(screen.getByRole("img", { name: "Jhol momo" })).toHaveAttribute(
    "src",
    "https://pictures.example/t/one",
  );
});

it("sends only what changed, the price as a string, and handles someone else's change", async () => {
  await show("i1");
  expect(screen.getByLabelText("Name")).toHaveValue("Jhol momo");
  expect(screen.getByLabelText("Category")).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Discard changes" }),
  ).toBeDisabled();
  await userEvent.clear(screen.getByLabelText("Price"));
  await userEvent.type(screen.getByLabelText("Price"), "13");
  stale = true;
  await save();
  expect(await screen.findByText("Someone else changed this")).toBeVisible();
  expect(calls[0]).toEqual({
    what: "patch i1",
    body: { price: "13.00" },
    ifMatch: '"3"',
  });
  // What was typed is kept, and the next save uses the newer version.
  expect(screen.getByLabelText("Price")).toHaveValue("13");
  stale = false;
  (items[0] as Row).version = 4;
  await userEvent.click(
    screen.getByRole("button", { name: "Load the newer version" }),
  );
  await waitFor(() =>
    expect(screen.queryByText("Someone else changed this")).toBeNull(),
  );
  await save();
  expect(await screen.findByText("Saved. Guests see it now.")).toBeVisible();
  expect(calls.at(-1)).toEqual({
    what: "patch i1",
    body: { price: "13.00" },
    ifMatch: '"4"',
  });
});

it("does not send a form with a missing name or a price that is not an amount", async () => {
  await show("i1");
  await userEvent.clear(screen.getByLabelText("Name"));
  await userEvent.clear(screen.getByLabelText("Price"));
  await userEvent.type(screen.getByLabelText("Price"), "twelve");
  await save();
  expect(screen.getByText("Give the item a name.")).toBeVisible();
  expect(screen.getByText("Enter a price, such as 12.50.")).toBeVisible();
  expect(calls).toEqual([]);
});

it("sets the option groups an item offers", async () => {
  await show("i1");
  const first = await screen.findByRole("checkbox", {
    name: "How would you like them?",
  });
  await waitFor(() => expect(first).toBeChecked());
  expect(
    screen.getByText(/Required · choose 1 · Steamed, Fried · shared/),
  ).toBeVisible();
  expect(screen.queryByRole("checkbox", { name: "Old group" })).toBeNull();
  await userEvent.click(screen.getByRole("checkbox", { name: "Extras" }));
  await save();
  await screen.findByText("Saved. Guests see it now.");
  expect(calls).toEqual([
    { what: "groups i1", body: { groupIds: ["g1", "g2"] }, ifMatch: '"3"' },
  ]);
});

it("leaves the groups alone when they cannot be read", async () => {
  onMenu = [];
  await show("i1");
  expect(
    await screen.findByText(
      /can only be read while guests can see it on Downtown's menu/,
    ),
  ).toBeVisible();
  expect(screen.queryByRole("checkbox")).toBeNull();
  await userEvent.type(screen.getByLabelText("Name"), " (8)");
  await save();
  await screen.findByText("Saved. Guests see it now.");
  expect(what()).toEqual(["patch i1"]);
});

it("archives after asking and goes back to the menu", async () => {
  await show("i1");
  await userEvent.click(
    screen.getByRole("button", { name: "Archive this item" }),
  );
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent(
    "Guests stop seeing Jhol momo straight away, for every location.",
  );
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Archive item" }),
  );
  await waitFor(() =>
    expect(push).toHaveBeenCalledWith("/admin/menu?location=loc"),
  );
  expect(calls[0]).toMatchObject({ what: "archive i1", ifMatch: '"3"' });
});

it("lets a manager read a shared item but not change it", async () => {
  roles = ["MANAGER"];
  await show("i1");
  expect(screen.getByText(/Only an owner changes it/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Save item" })).toBeNull();
  expect(
    screen.queryByRole("button", { name: "Archive this item" }),
  ).toBeNull();
  expect(screen.getByLabelText("Name")).toBeDisabled();
});

it("shows the preview in a frame of the storefront, which takes only a dish card's text", async () => {
  await show("i1");
  expect(screen.getByTitle("The item as guests see it")).toHaveAttribute(
    "src",
    "/preview/dish",
  );
  expect(
    readPreviewDish({
      name: "Momo",
      description: 7,
      price: "$1.00",
      imageUrl: "javascript:alert(1)",
      tags: ["Vegan", 3, ""],
      extra: "ignored",
    }),
  ).toEqual({
    name: "Momo",
    description: "",
    price: "$1.00",
    imageUrl: undefined,
    tags: ["Vegan"],
  });
  expect(
    readPreviewDish({ imageUrl: "https://pictures.example/a.jpg" })?.imageUrl,
  ).toBe("https://pictures.example/a.jpg");
  expect(readPreviewDish("nope")).toBeUndefined();
});

it("gives a location its own price, marks it, and takes it away again", async () => {
  await show("i1");
  const card = screen.getByRole("region", {
    name: "Where and when it is sold",
  });
  await userEvent.type(
    within(card).getByLabelText("Own price at Downtown"),
    "13",
  );
  await userEvent.click(
    within(card).getByRole("button", { name: "Set Downtown’s price" }),
  );
  expect(
    await within(card).findByText(/\$13\.00 \(its own price\)/),
  ).toBeVisible();
  expect(calls[0]).toMatchObject({
    what: "place i1 loc",
    body: { price: "13.00" },
  });
  await userEvent.click(
    within(card).getByRole("button", {
      name: "Use the menu price at Downtown",
    }),
  );
  await waitFor(() => expect(calls[1]).toMatchObject({ what: "clear i1 loc" }));
  await waitFor(() =>
    expect(within(card).queryByText(/its own price/)).toBeNull(),
  );
});

it("sells out at one location until it next opens, or everywhere", async () => {
  await show("i1");
  const card = screen.getByRole("region", {
    name: "Where and when it is sold",
  });
  await userEvent.selectOptions(
    within(card).getByLabelText("Stock at Downtown"),
    "today",
  );
  await waitFor(() =>
    expect(calls[0]).toMatchObject({
      what: "place i1 loc",
      body: {
        availability: "SOLD_OUT",
        soldOutUntil: "2099-01-01T16:00:00.000Z",
      },
    }),
  );
  expect(
    await within(card).findByText(/Sold out until .*· \$12\.50/),
  ).toBeVisible();
  await userEvent.selectOptions(
    within(card).getByLabelText("Stock at Downtown"),
    "same",
  );
  await waitFor(() => expect(calls[1]).toMatchObject({ what: "clear i1 loc" }));
  await userEvent.selectOptions(
    within(card).getByLabelText("Stock at every location"),
    "hidden",
  );
  await waitFor(() =>
    expect(calls[2]).toMatchObject({
      what: "stock i1",
      body: { availability: "HIDDEN" },
      ifMatch: '"3"',
    }),
  );
});

it("lets a manager set their location's stock and price on a shared item", async () => {
  roles = ["MANAGER"];
  await show("i1");
  const card = screen.getByRole("region", {
    name: "Where and when it is sold",
  });
  expect(within(card).queryByLabelText("Stock at every location")).toBeNull();
  await userEvent.selectOptions(
    within(card).getByLabelText("Stock at Downtown"),
    "out",
  );
  await waitFor(() =>
    expect(calls[0]).toMatchObject({
      what: "place i1 loc",
      body: { availability: "SOLD_OUT" },
    }),
  );
  expect(calls[0]?.body).not.toHaveProperty("soldOutUntil");
});
