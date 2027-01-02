import { describe, expect, it } from "vitest";
import type { KitchenSetupRequest } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import {
  assign,
  type Choice,
  changeStation,
  freeColor,
  kitchenMenu,
  kitchenProblem,
  lastSeen,
  lateSchema,
  leftOver,
  type MenuPart,
  madeWords,
  makerOf,
  nameProblem,
  nextChoices,
  StationGone,
  typedEarly,
  withChoices,
} from "./kitchen-rules";

const part = (id: string, ...dishes: string[]): MenuPart => ({
  id,
  name: id,
  description: `All the ${id}`,
  dishes: dishes.map((name) => ({ id: name, name, categoryId: id })),
});
const mains = part("Mains", "Curry", "Burger", "Pizza");
const sides = part("Sides", "Chips", "Salad");
const menu = [mains, sides];
const setup = (
  ...stations: [id: string, categoryIds: string[], itemIds: string[]][]
): KitchenSetupRequest => ({
  lateYellowMinutes: 10,
  lateRedMinutes: 20,
  stations: stations.map(([id, categoryIds, itemIds]) => ({
    id,
    name: id,
    color: "#b3261e",
    categoryIds,
    itemIds,
  })),
});

describe("what a station makes", () => {
  it("is its categories less what others picked, and the dishes it picked", () => {
    const now = setup(["Grill", ["Mains"], []], ["Wok", [], ["Curry"]]);
    expect(makerOf(now, mains.dishes[0])?.id).toBe("Wok");
    expect(madeWords(now, now.stations[0], menu)).toEqual({
      makes: "Mains · 2 items",
      about: "All the Mains",
    });
    expect(madeWords(now, now.stations[1], menu)).toEqual({
      makes: "Curry",
      about: "1 item picked from Mains",
    });
  });

  it("names three picked dishes and counts the rest", () => {
    const now = setup([
      "Wok",
      [],
      ["Curry", "Burger", "Pizza", "Chips", "Salad"],
    ]);
    expect(madeWords(now, now.stations[0], menu)).toEqual({
      makes: "Curry, Burger, Pizza, 2 more",
      about: "5 items picked from Mains, Sides",
    });
  });

  it("leaves out dishes that are only on another location's menu", () => {
    const shown = kitchenMenu(
      [
        { id: "c", name: "Mains" },
        { id: "old", archived: true },
      ],
      () => [
        { id: "1", name: "Everywhere" },
        { id: "2", name: "Here", locationId: "here" },
        { id: "3", name: "There", locationId: "there" },
        { id: "4", name: "Gone", archived: true },
      ],
      "here",
    );
    expect(shown.map(({ id }) => id)).toEqual(["c"]);
    expect(shown[0].dishes.map(({ name }) => name)).toEqual([
      "Everywhere",
      "Here",
    ]);
  });
});

describe("what no station makes", () => {
  it("is one row for a category nobody touched, and a row a dish otherwise", () => {
    const { count, rows } = leftOver(setup(["Wok", [], ["Curry"]]), menu);
    expect(count).toBe(4);
    expect(rows.map((row) => row.dish?.name ?? row.part.name)).toEqual([
      "Burger",
      "Pizza",
      "Sides",
    ]);
  });

  it("is nothing for an empty category or a menu given out", () => {
    const all = setup(["Grill", ["Mains", "Sides"], []]);
    expect(leftOver(all, [...menu, part("Empty")])).toEqual({
      count: 0,
      rows: [],
    });
  });
});

describe("choosing items", () => {
  const tick = (of: MenuPart, name?: string, on = true): Choice => ({
    part: of,
    dish: of.dishes.find((dish) => dish.name === name),
    on,
  });
  const made = (now: KitchenSetupRequest, ...choices: Choice[]) =>
    Object.fromEntries(
      withChoices(now, "Wok", choices).stations.map((station) => [
        station.id,
        [...station.categoryIds, ...station.itemIds],
      ]),
    );
  const now = setup(["Grill", ["Mains"], ["Chips"]], ["Wok", [], ["Curry"]]);

  it("takes a category or a dish from the station that had it", () => {
    expect(made(now, tick(mains))).toEqual({
      Grill: ["Chips"],
      Wok: ["Mains"],
    });
    expect(made(now, tick(sides, "Chips"))).toEqual({
      Grill: ["Mains"],
      Wok: ["Curry", "Chips"],
    });
  });

  it("gives a cleared dish back to its category's station", () => {
    expect(made(now, tick(mains, "Curry", false))).toEqual({
      Grill: ["Mains", "Chips"],
      Wok: [],
    });
  });

  it("brings a dish back to its category by taking off the other station's pick", () => {
    expect(made(now, tick(sides), tick(sides, "Chips"))).toEqual({
      Grill: ["Mains"],
      Wok: ["Sides", "Curry"],
    });
  });

  it("forgets a box that was ticked and cleared, so nothing picked is lost", () => {
    const once = nextChoices(now, "Wok", [], tick(mains));
    expect(once).toHaveLength(1);
    expect(
      nextChoices(now, "Wok", once, tick(mains, undefined, false)),
    ).toEqual([]);
  });

  it("keeps what someone else changed meanwhile", () => {
    const newer = setup(["Hot line", ["Mains"], []], ["Wok", ["Sides"], []]);
    expect(made(newer, tick(mains, "Pizza"))).toEqual({
      "Hot line": ["Mains"],
      Wok: ["Sides", "Pizza"],
    });
  });

  it("notices that the station is gone, also with nothing chosen", () => {
    expect(() => withChoices(setup(), "Wok", [])).toThrow(StationGone);
    expect(() => assign(setup(), "itemIds", "Curry", "Wok")).toThrow(
      StationGone,
    );
    expect(() => changeStation(setup(), "Wok", (same) => same)).toThrow(
      StationGone,
    );
  });
});

it("refuses an empty name and one another station has", () => {
  const now = setup(["Grill", [], []], ["Wok", [], []]);
  expect(nameProblem(now, undefined, "  ")).toBe("Enter a name.");
  expect(nameProblem(now, "Wok", " grill ")).toMatch(/Another/);
  expect(nameProblem(now, "Wok", "WOK")).toBeUndefined();
});

it("offers a colour no station has, and starts over when all are taken", () => {
  expect(freeColor(setup(["Grill", [], []]))).toBe("#1b3e8a");
  let now = setup();
  const seen = new Set<string>();
  for (let i = 0; i < 8; i++) {
    const color = freeColor(now);
    seen.add(color);
    now = {
      ...now,
      stations: [
        ...now.stations,
        { id: `${i}`, name: `${i}`, color, categoryIds: [], itemIds: [] },
      ],
    };
  }
  expect(seen.size).toBe(8);
  expect(freeColor(now)).toBe("#b3261e");
});

it("reads how much earlier a station starts, where nothing means none", () => {
  expect(["", " 15 ", "0", "120"].map(typedEarly)).toEqual([0, 15, 0, 120]);
  for (const wrong of ["121", "-5", "1.5", "ten"])
    expect(typedEarly(wrong), wrong).toBeUndefined();
});

it("takes whole minutes, yellow before red, up to four hours", () => {
  const ok = (lateYellowMinutes: number, lateRedMinutes: number) =>
    lateSchema.safeParse({ lateYellowMinutes, lateRedMinutes }).success;
  expect(ok(1, 240)).toBe(true);
  for (const [yellow, red] of [
    [0, 5],
    [5, 5],
    [9, 5],
    [5, 241],
    [1.5, 5],
    [Number.NaN, 5],
  ])
    expect(ok(yellow, red), `${yellow} and ${red}`).toBe(false);
});

it("says a refusal in its own words", () => {
  const problem = (status: number, code: string) =>
    kitchenProblem(
      new ApiProblem({ code, title: code }, new Response(null, { status })),
    );
  expect(problem(412, "PRECONDITION_FAILED")).toMatch(/Someone else changed/);
  expect(problem(409, "STALE_VERSION")).toMatch(/Someone else changed/);
  expect(problem(422, "KITCHEN_SETUP_INVALID")).toMatch(
    /setup or menu changed/,
  );
  expect(problem(403, "FORBIDDEN")).toMatch(/role/);
  expect(kitchenProblem(new StationGone())).toMatch(/removed this station/);
});

it("says when a device was last seen, and marks one that went silent", () => {
  const now = Date.parse("2026-12-29T18:00:00Z");
  const seen = (lastSeenAt?: string) =>
    lastSeen({ lastSeenAt }, now, "America/New_York");
  expect(seen()).toEqual({ label: "Never", tone: "warn" });
  expect(seen("2026-12-29T17:59:00Z")).toEqual({ label: "Now", tone: "ok" });
  expect(seen("2026-12-29T17:46:00Z")).toEqual({
    label: "14 min ago",
    tone: "ok",
  });
  expect(seen("2026-12-29T17:30:00Z").tone).toBe("warn");
  expect(seen("2026-12-29T02:58:00Z").label.replace(/\s/g, " ")).toBe(
    "Yesterday, 9:58 PM",
  );
});
