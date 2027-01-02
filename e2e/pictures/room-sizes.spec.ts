import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type Browser,
  type BrowserContextOptions,
  expect,
  type Page,
  test,
} from "@playwright/test";
import { checkPage, watch } from "../check-page";
import { accounts, asOwner, password, pressSignIn } from "../local/backend";

const out = join(process.cwd(), "out");
mkdirSync(out, { recursive: true });
const after = "http://demo.localhost:3200";
const before = "http://demo.localhost:3201";
const desk = { viewport: { width: 1280, height: 1000 } };
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

async function open(browser: Browser, baseURL: string, options: BrowserContextOptions) {
  const context = await browser.newContext({ ...options, baseURL });
  const page = await context.newPage();
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.owner);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  await page.goto(`/admin/settings?location=${await main(page)}&tab=tables`);
  await expect(button(page, "Add a room")).toBeVisible({ timeout: 20_000 });
  return page;
}
const main = async (page: Page) =>
  (await (await page.request.get("/api/v1/locations")).json()).content.find(
    (one: { slug: string }) => one.slug === "main",
  ).id as string;
const plan = (page: Page) => page.getByRole("group", { name: /^Plan of / });
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });
const read = async (page: Page) => {
  const answer = await page.request.get(
    `/api/v1/locations/${await main(page)}/dining-setup`,
    { headers: await asOwner(page.request) },
  );
  return { setup: await answer.json(), etag: answer.headers().etag ?? "" };
};
const put = async (page: Page, setup: object) => {
  const { etag } = await read(page);
  const saved = await page.request.put(
    `/api/v1/locations/${await main(page)}/dining-setup`,
    { headers: { ...(await asOwner(page.request)), "If-Match": etag }, data: setup },
  );
  expect(saved.status(), await saved.text()).toBe(200);
};
const save = async (page: Page) => {
  await button(page, "Save the layout").click();
  // Disabled for good, and not only while it saves.
  await expect(button(page, "Save the layout")).toHaveAttribute("disabled", "", { timeout: 15_000 });
};
const card = (page: Page) => page.getByRole("region", { name: "Layout" }).or(page.locator('[aria-label="Layout"]')).first();
async function shot(page: Page, name: string, full = false) {
  await page.mouse.move(0, 0);
  await page.screenshot({ path: join(out, `${name}.png`), fullPage: full });
}
const shotOf = async (page: Page, name: string) => {
  await page.mouse.move(0, 0);
  const picture = await plan(page).screenshot();
  writeFileSync(join(out, `${name}.png`), picture);
  return picture;
};
const table = (name: string, seats: number, shape: string, x: number, y: number) => ({ name, seats, shape, x, y });
const rooms = [
  {
    name: "Dining room",
    tables: [
      table("1", 2, "SQUARE", 11, 14),
      table("2", 2, "SQUARE", 33, 14),
      table("3", 4, "SQUARE", 58, 14),
      table("4", 4, "SQUARE", 86, 14),
      table("5", 4, "ROUND", 14, 48),
      table("6", 8, "ROUND", 44, 50),
      table("7", 6, "RECTANGLE", 80, 50),
      table("8", 10, "RECTANGLE", 27, 86),
      table("9", 4, "SQUARE", 76, 86),
    ],
  },
  { name: "Patio", tables: [table("P1", 4, "ROUND", 20, 30), table("P2", 4, "ROUND", 60, 30)] },
];
const sizes = (setup: { rooms: { width?: number; height?: number; name: string; tables: { name: string; width?: number; height?: number }[] }[] }) =>
  Object.fromEntries(setup.rooms.flatMap((room) => [[room.name, [room.width, room.height]], ...room.tables.map((one) => [one.name, [one.width, one.height]])]));

test("before: both websites draw the same room with today's server", async ({ browser }) => {
  const old = await open(browser, before, desk);
  await put(old, { tablesOn: true, rooms, courses: [] });
  await old.reload();
  await expect(button(old, "Table 7, 6 seats")).toBeVisible();
  const was = await shotOf(old, "plan before, desktop");
  await button(old, "Table 7, 6 seats").click();
  await shot(old, "1 before, desktop", true);
  const small = await open(browser, before, phone);
  await shotOf(small, "plan before, phone");
  await button(small, "Table 1, 2 seats").click();
  await shot(small, "2 before, phone", true);

  const next = await open(browser, after, desk);
  await expect(button(next, "Table 7, 6 seats")).toBeVisible();
  expect(was.equals(await shotOf(next, "plan, new website on today's server"))).toBe(true);
  await button(next, "Table 7, 6 seats").click();
  await expect(next.getByText("Room size")).toHaveCount(0);
  await expect(button(next, "Size of table 7")).toHaveCount(0);
  // Its saves are understood by a server that knows no sizes.
  await button(next, "Table 7, 6 seats").press("ArrowUp");
  await save(next);
  await button(next, "Table 7, 6 seats").press("ArrowDown");
  await save(next);
  expect((await read(next)).setup.rooms[0].tables[6]).toMatchObject({ x: 80, y: 50 });
});

test("after: sizes by mouse, finger and keyboard, kept and shown", async ({ browser }) => {
  const page = await open(browser, after, desk);
  const problems = watch(page);
  await expect(button(page, "Table 7, 6 seats")).toBeVisible();
  // What was there looks as it did, to the last pixel.
  const same = readFileSync(join(out, "plan before, desktop.png"));
  expect(same.equals(await shotOf(page, "plan after the update, desktop"))).toBe(true);
  expect(sizes((await read(page)).setup)).toMatchObject({ "Dining room": [100, 100], "7": [100, 100] });

  // By mouse: two presses, then its corner.
  await button(page, "Table 7, 6 seats").click();
  await shot(page, "3 a table chosen, desktop", true);
  await button(page, "Make the table smaller").click();
  await expect(page.getByText("90%").first()).toBeVisible();
  await button(page, "Undo").click();
  await button(page, "Table 3, 4 seats").click();
  const corner = button(page, "Size of table 3");
  const at = await corner.boundingBox();
  const own = await button(page, "Table 3, 4 seats").boundingBox();
  if (!at || !own) throw new Error("no corner");
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + 40, at.y + 60, { steps: 6 });
  await page.mouse.up();
  const grown = await button(page, "Table 3, 4 seats").boundingBox();
  expect(grown?.height).toBeGreaterThan(own.height * 1.3);
  expect(Math.abs((grown?.x ?? 0) - own.x)).toBeLessThan(6);
  expect(Math.abs((grown?.y ?? 0) - own.y)).toBeLessThan(6);

  // The room, and a table in the new part.
  for (let i = 0; i < 4; i++) await button(page, "Make the room wider").click();
  await button(page, "Make the room higher").click();
  await shot(page, "4 a wider room, desktop", true);
  await page
    .getByText("Add a table", { exact: true })
    .locator("..")
    .getByRole("button", { name: "Round" })
    .click();
  // By keyboard alone: the new table's corner.
  const ten = page.getByRole("button", { name: /^Size of table 10$/ });
  await ten.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  await button(page, "Table 10, 4 seats").focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowUp");
  await save(page);
  const kept = sizes((await read(page)).setup);
  writeFileSync(join(out, "saved.json"), JSON.stringify((await read(page)).setup, null, 1));
  expect(kept).toMatchObject({ "Dining room": [140, 110], "10": [140, 140], "7": [100, 100], Patio: [100, 100] });
  expect(kept["3"]?.[1]).toBeGreaterThan(130);
  await page.reload();
  await expect(button(page, "Table 10, 4 seats")).toBeVisible();
  await shot(page, "5 saved and loaded again, desktop", true);
  await checkPage(page, "tables", true, ["label-content-name-mismatch"]);

  // Not smaller than its tables allow.
  for (let i = 0; i < 9; i++) {
    if (await page.getByText(/is in the way\. Move it first/).count()) break;
    await button(page, "Make the room narrower").click();
  }
  await expect(page.getByText(/is in the way\. Move it first/)).toBeVisible();
  await shot(page, "6 the room goes no smaller, desktop", true);

  // The website from before keeps the sizes when it saves.
  const old = await open(browser, before, desk);
  await button(old, "Table 1, 2 seats").click();
  await button(old, "One seat more").click();
  await save(old);
  const again = (await read(old)).setup;
  expect(again.rooms[0].tables[0].seats).toBe(3);
  expect(sizes(again)).toEqual(kept);

  // By finger, on a phone.
  const small = await open(browser, after, phone);
  const ours = watch(small);
  await button(small, "Table 1, 3 seats").tap();
  const handle = button(small, "Size of table 1");
  await handle.scrollIntoViewIfNeeded();
  await shot(small, "7 a table chosen, phone");
  const spot = await handle.boundingBox();
  if (!spot) throw new Error("no handle");
  const from = { x: spot.x + spot.width / 2, y: spot.y + spot.height / 2 };
  const touch = await small.context().newCDPSession(small);
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  for (const part of [0.3, 0.6, 1])
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x + 30 * part, y: from.y + 30 * part }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await shot(small, "8 a table made larger by finger, phone");
  await button(small, "Make the room wider").tap();
  await shot(small, "9 table and room, phone", true);
  await save(small);
  const last = sizes((await read(small)).setup);
  expect(last["1"]?.[0]).toBeGreaterThan(110);
  expect(last["Dining room"]).toEqual([150, 110]);
  await checkPage(small, "tables-phone", true, ["label-content-name-mismatch"]);
  expect(ours).toEqual([]);
  expect(problems).toEqual([]);
});
