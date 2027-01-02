import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from "@playwright/test";
import { besideBoard, boardsDir } from "../boards";
import { checkPage, watch } from "../check-page";
import {
  accounts,
  asOwner,
  cancelOrder,
  password,
  pressSignIn,
} from "./backend";

// KAN-385: a manager sets the kitchen up, and the next order's lines carry
// the station that makes them, against the real backend.

const path = (id: string) => `/api/v1/locations/${id}/kitchen-setup`;
const readSetup = async (request: APIRequestContext, id: string) => {
  const read = await request.get(path(id), {
    headers: await asOwner(request),
  });
  expect(read.status(), await read.text()).toBe(200);
  return { setup: await read.json(), etag: read.headers().etag ?? "" };
};
const saveSetup = async (
  request: APIRequestContext,
  id: string,
  change: object,
) => {
  const { setup, etag } = await readSetup(request, id);
  const saved = await request.put(path(id), {
    headers: { ...(await asOwner(request)), "If-Match": etag },
    data: { ...setup, ...change },
  });
  expect(saved.status(), await saved.text()).toBe(200);
};

let locationId = "";
test.beforeEach(async ({ request }) => {
  [{ id: locationId }] = (
    await (await request.get("/api/v1/locations")).json()
  ).content;
  await empty(request);
});
test.afterEach(({ request }) => empty(request));
const empty = (request: APIRequestContext) =>
  saveSetup(request, locationId, {
    stations: [],
    lateYellowMinutes: 10,
    lateRedMinutes: 20,
  });

async function open(page: Page, email: string, tab: string) {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  await page.goto(`/admin/settings?location=${locationId}&tab=${tab}`);
}
const row = (page: Page, name: string) =>
  page
    .getByRole("list", { name: "Stations", exact: true })
    .getByRole("listitem")
    .filter({ hasText: name });
async function addStation(page: Page, name: string) {
  await page.getByRole("button", { name: "Add a station" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill(name);
  await page.getByRole("button", { name: "Add station" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(row(page, name)).toBeVisible();
}
/** Keeps the page beside its board, where the boards are at hand. */
const compare = async (page: Page, board: string, name: string) => {
  const browser = page.context().browser();
  if (boardsDir() && browser) await besideBoard(browser, page, board, name);
};

test("a manager sets up three stations and the whole menu, and an order's lines carry them", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const problems = watch(page);
  await open(page, accounts.manager, "stations");
  await expect(page.getByText(/has no stations yet/)).toBeVisible();
  await checkPage(page, "kitchen-no-stations");

  for (const name of ["Grill", "Wok", "Drinks"]) await addStation(page, name);
  await checkPage(page, "kitchen-stations-new");

  // A whole category in one press, then one of its dishes somewhere else.
  await page.getByRole("combobox", { name: "Station for Mains" }).click();
  await page.getByRole("option", { name: "Grill" }).click();
  await expect(row(page, "Grill")).toContainText("Mains · 3 items");
  await row(page, "Wok")
    .getByRole("button", { name: /Choose items/ })
    .click();
  const dialog = page.getByRole("dialog", { name: "What Wok makes" });
  await dialog.getByText("Pick single items of Mains").click();
  await dialog.getByRole("checkbox", { name: "Chicken Curry" }).check();
  await checkPage(page, "kitchen-choose-items");
  await dialog.getByRole("button", { name: "Save items" }).click();
  await expect(dialog).toBeHidden();
  await expect(row(page, "Wok")).toContainText("Chicken Curry");
  await expect(row(page, "Grill")).toContainText("Mains · 2 items");

  // The dishes nobody makes, down to none.
  const left = page.getByRole("region", { name: "Items with no station" });
  await expect(left.getByText("2 items", { exact: true })).toBeVisible();
  await row(page, "Drinks")
    .getByRole("button", { name: /Choose items/ })
    .click();
  await page.getByText("Pick single items of Starters").click();
  await page.getByRole("checkbox", { name: "Tomato Soup" }).check();
  await page.getByRole("button", { name: "Save items" }).click();
  await expect(left.getByText("1 item", { exact: true })).toBeVisible();
  await checkPage(page, "kitchen-stations");
  await compare(page, "AdminStations", "stations");

  // An order placed now goes to the stations; the dish with none, to Expo.
  const { categories } = await (
    await request.get(`/api/v1/locations/${locationId}/menu`)
  ).json();
  const dishes = categories.flatMap(
    (category: { items: { id: string; name: string }[] }) => category.items,
  );
  const headers = await asOwner(request);
  const placed = await request.post(
    `/api/v1/locations/${locationId}/staff-orders`,
    {
      headers: { ...headers, "Idempotency-Key": crypto.randomUUID() },
      data: {
        fulfillment: "PICKUP",
        lines: dishes.map(({ id }: { id: string }) => ({
          itemId: id,
          quantity: 1,
        })),
      },
    },
  );
  expect(placed.status(), await placed.text()).toBe(201);
  const { id } = await placed.json();
  const order = await (
    await request.get(`/api/v1/orders/${id}`, { headers })
  ).json();
  await cancelOrder(request, id);
  expect(
    Object.fromEntries(
      order.lines.map(
        (line: { itemName: string; station?: { name: string } }) => [
          line.itemName,
          line.station?.name,
        ],
      ),
    ),
  ).toEqual({
    "Garlic Bread": undefined,
    "Tomato Soup": "Drinks",
    "Margherita Pizza": "Grill",
    "Chicken Curry": "Wok",
    "Veggie Burger": "Grill",
  });

  await page
    .getByRole("combobox", { name: "Station for Garlic Bread" })
    .click();
  await page.getByRole("option", { name: "Grill" }).click();
  await expect(
    left.getByText("Every item on the menu has a station."),
  ).toBeVisible();

  // Late times, a new order of the stations, a new name, and one removed.
  await page.getByLabel("Turns yellow after").fill("15");
  await page.getByLabel("Turns red after").fill("12");
  const save = page.getByRole("button", { name: "Save the late times" });
  await save.click();
  await expect(page.getByText("Red has to come after yellow.")).toBeVisible();
  await page.getByLabel("Turns yellow after").fill("8");
  await save.click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  await page.getByRole("button", { name: "Move Drinks" }).press("Home");
  await expect(page.getByText("Drinks moved to 1 of 3.")).toBeAttached();
  await expect(async () => {
    const { setup } = await readSetup(request, locationId);
    expect(setup.stations[0].name).toBe("Drinks");
  }).toPass();
  await row(page, "Drinks")
    .getByRole("button", { name: /^Change/ })
    .click();
  await page.getByRole("textbox", { name: "Name" }).fill("wok");
  await page.getByRole("button", { name: "Save station" }).click();
  await expect(page.getByText("Another station has this name.")).toBeVisible();
  await page.getByRole("textbox", { name: "Name" }).fill("Cold and drinks");
  await page.getByRole("textbox", { name: "Color" }).fill("#0b6e75");
  await page.getByLabel("Starts earlier, in minutes").fill("15");
  await checkPage(page, "kitchen-rename");
  await page.getByRole("button", { name: "Save station" }).click();
  await row(page, "Wok")
    .getByRole("button", { name: /More actions/ })
    .click();
  await page.getByRole("menuitem", { name: "Remove station" }).click();
  await checkPage(page, "kitchen-remove");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove station" })
    .click();
  await expect(row(page, "Wok")).toHaveCount(0);
  await page.reload();
  await expect(row(page, "Cold and drinks")).toContainText("Tomato Soup");
  await expect(row(page, "Grill")).toContainText(
    "Mains · 3 items, Garlic Bread",
  );
  const { setup } = await readSetup(request, locationId);
  expect(setup).toMatchObject({
    lateYellowMinutes: 8,
    lateRedMinutes: 12,
    stations: [
      { name: "Cold and drinks", color: "#0b6e75", earlyMinutes: 15 },
      { name: "Grill" },
    ],
  });
  expect(problems).toEqual([]);
});

test("two people change the kitchen at once, and neither loses the other's work", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const other = await (
    await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      viewport: page.viewportSize(),
    })
  ).newPage();
  await open(page, accounts.manager, "stations");
  await addStation(page, "Grill");
  await open(other, accounts.owner, "stations");
  await expect(row(other, "Grill")).toBeVisible();

  // Both choose; the owner saves first.
  await row(page, "Grill")
    .getByRole("button", { name: /Choose/ })
    .click();
  await page.getByRole("checkbox", { name: /All of Mains/ }).check();
  await row(other, "Grill")
    .getByRole("button", { name: /^Change/ })
    .click();
  await other.getByRole("textbox", { name: "Name" }).fill("Hot line");
  await other.getByRole("button", { name: "Save station" }).click();
  await expect(row(other, "Hot line")).toBeVisible();

  const save = page.getByRole("button", { name: "Save items" });
  await save.click();
  await expect(
    page.getByText(/Someone else changed the kitchen a moment ago/),
  ).toBeVisible();
  // The newer name is there, and so is what this person ticked.
  await expect(
    page.getByRole("dialog", { name: "What Hot line makes" }),
  ).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: /All of Mains/ }),
  ).toBeChecked();
  await checkPage(page, "kitchen-conflict");
  await save.click();
  await expect(row(page, "Hot line")).toContainText("Mains · 3 items");

  // The owner removes the station while the manager is choosing.
  await row(page, "Hot line")
    .getByRole("button", { name: /Choose/ })
    .click();
  await page.getByRole("checkbox", { name: /All of Starters/ }).check();
  await other.reload();
  await row(other, "Hot line")
    .getByRole("button", { name: /More actions/ })
    .click();
  await other.getByRole("menuitem", { name: "Remove station" }).click();
  await other
    .getByRole("dialog")
    .getByRole("button", { name: "Remove station" })
    .click();
  await expect(other.getByText(/has no stations yet/)).toBeVisible();
  await save.click();
  await expect(
    page.getByText("Someone else removed this station a moment ago."),
  ).toBeVisible();
  await other.close();
});

test("a manager sees the paired devices and unpairs one", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const headers = await asOwner(request);
  const devices = `/api/v1/admin/locations/${locationId}/devices`;
  const pair = async (name: string, kind: string) => {
    const paired = await request.post(devices, {
      headers,
      data: { name, kind },
    });
    expect(paired.status(), await paired.text()).toBe(201);
    return paired.json();
  };
  const signIn = (credential: string) =>
    request.post("/api/v1/auth/device", { data: { credential } });
  const before = await (await request.get(devices, { headers })).json();
  for (const { id } of before.content)
    await request.delete(`${devices}/${id}`, { headers });

  const problems = watch(page);
  await open(page, accounts.manager, "devices");
  await expect(
    page.getByText(/No till or kitchen screen is paired to/),
  ).toBeVisible();
  await checkPage(page, "kitchen-no-devices");

  await pair("Front counter", "TILL");
  // As a manager does it: a code from this page, typed on the screen itself.
  await page.getByRole("button", { name: "Pair a device" }).click();
  await page.getByRole("radio", { name: "Kitchen screen" }).check();
  await page.getByLabel("Name").fill("Pass");
  await checkPage(page, "kitchen-pair");
  await page.getByRole("button", { name: "Generate code" }).click();
  const shown = page.getByRole("dialog", { name: "Type this on Pass" });
  const code = await shown.getByText(/^[2-9A-Z]{5}-[2-9A-Z]{5}$/).innerText();
  await checkPage(page, "kitchen-pair-code");
  const typeIt = () =>
    request.post("/api/v1/auth/device/pairing", { data: { code } });
  const pass = await (await typeIt()).json();
  expect((await typeIt()).status()).toBe(422);
  await shown.getByRole("button", { name: "Done" }).click();
  expect((await signIn(pass.credential)).status()).toBe(200);
  await page.reload();
  const line = (name: string) =>
    page.getByRole("row").filter({ hasText: name });
  await expect(line("Front counter")).toContainText("Till");
  await expect(line("Front counter")).toContainText("Not yet");
  await expect(line("Pass")).toContainText("Kitchen screen");
  await expect(line("Pass")).toContainText("Now");
  await checkPage(page, "kitchen-devices");
  await compare(page, "AdminDevices", "devices");

  await page.getByRole("button", { name: "Unpair Pass" }).click();
  await checkPage(page, "kitchen-unpair");
  await page
    .getByRole("dialog", { name: "Unpair Pass?" })
    .getByRole("button", { name: "Unpair" })
    .click();
  // The rows are hidden behind the dialog until the answer is here.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(line("Pass")).toHaveCount(0);
  expect((await signIn(pass.credential)).status()).toBe(401);
  await request.delete(
    `${devices}/${(await (await request.get(devices, { headers })).json()).content[0].id}`,
    { headers },
  );
  expect(problems).toEqual([]);
});

test("staff can't open the kitchen's setup", async ({ page }) => {
  for (const tab of ["stations", "devices"]) {
    if (tab === "stations") await open(page, accounts.staff, tab);
    else await page.goto(`/admin/settings?location=${locationId}&tab=${tab}`);
    await expect(
      page.getByText("This screen is not for your role"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Add a station" }),
    ).toBeHidden();
  }
});

test("a category takes longer, one dish of it doesn't, and the kitchen's ticket says so", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const headers = await asOwner(request);
  const { categories } = await (
    await request.get(`/api/v1/locations/${locationId}/menu`)
  ).json();
  const mains = categories.find(
    ({ name }: { name: string }) => name === "Mains",
  );
  const [slow, usual] = mains.items;
  /** As before any manager chose, also when this test stopped half way. */
  for (const path of [`categories/${mains.id}`, `items/${usual.id}`]) {
    const reset = await request.patch(`/api/v1/menu/${path}`, {
      headers: {
        ...headers,
        "If-Match": "*",
        "Content-Type": "application/merge-patch+json",
      },
      data: JSON.stringify({ kitchenSlow: null }),
    });
    expect(reset.status(), await reset.text()).toBe(200);
  }
  await open(page, accounts.manager, "stations");
  await page.goto(`/admin/menu?location=${locationId}`);
  await page.getByRole("button", { name: "Demo Kitchen only" }).click();
  const pace = async (button: string, choice: string, save: string) => {
    await page.getByRole("button", { name: button }).first().click();
    const time = page.getByRole("group", { name: "Time to make" });
    await time.getByText(choice, { exact: true }).click();
    await checkPage(
      page,
      `kitchen-pace-${save.toLowerCase().replace(" ", "-")}`,
    );
    await page.getByRole("button", { name: save }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
  };
  await page
    .getByRole("button", { name: /^Mains/ })
    .first()
    .click();
  await pace("Edit category", "Takes longer", "Save category");
  await page.goto(`/admin/menu/items/${usual.id}?location=${locationId}`);
  const time = page.getByRole("group", { name: "Time to make" });
  await time.getByText("Like most dishes", { exact: true }).click();
  await checkPage(page, "kitchen-pace-dish");
  await page.getByRole("button", { name: "Save item" }).click();
  await expect(page.getByText(/^Saved/).first()).toBeVisible();
  const placed = await request.post(
    `/api/v1/locations/${locationId}/staff-orders`,
    {
      headers: { ...headers, "Idempotency-Key": crypto.randomUUID() },
      data: {
        fulfillment: "PICKUP",
        lines: [slow, usual].map(({ id }) => ({ itemId: id, quantity: 1 })),
      },
    },
  );
  const { id } = await placed.json();
  const tickets = await (
    await request.get(`/api/v1/locations/${locationId}/kitchen-tickets`, {
      headers,
    })
  ).json();
  const ticket = tickets.find(
    ({ orderId }: { orderId: string }) => orderId === id,
  );
  await cancelOrder(request, id);
  expect(
    ticket.lines.map((line: { slow?: boolean }) => line.slow ?? false),
  ).toEqual([true, false]);
});
