import { expect, it } from "vitest";
import {
  chairsOf,
  changeTable,
  chargeWords,
  coursesProblem,
  cutOff,
  draggedTo,
  freePlace,
  giveCategory,
  keepsSizes,
  moveToRoom,
  newTable,
  onPlan,
  type PlanRoom,
  type PlanTable,
  planProblem,
  resizeRoom,
  roomNameProblem,
  roomsOf,
  roomsRequest,
  setupOf,
  sizeOf,
  stepped,
  tableLimits,
  withoutTable,
} from "./table-rules";

const usual = { width: 100, height: 100 };
const table = (name: string, more: Partial<PlanTable> = {}): PlanTable => ({
  key: name,
  id: name,
  name,
  seats: 2,
  shape: "SQUARE",
  x: 20,
  y: 20,
  ...usual,
  ...more,
});
const room = (name: string, ...tables: PlanTable[]): PlanRoom => ({
  key: name,
  name,
  ...usual,
  tables,
});

it("keeps all of a table on the plan", () => {
  const long = { shape: "RECTANGLE", seats: 10 } as const;
  expect(onPlan(long, { x: -5, y: 200 }, usual)).toEqual({ x: 23, y: 88 });
  expect(onPlan(long, { x: 50.4, y: 50 }, usual)).toEqual({ x: 50, y: 50 });
  expect(sizeOf({ shape: "SQUARE", seats: 4 }).width).toBeGreaterThan(
    sizeOf({ shape: "SQUARE", seats: 2 }).width,
  );
});

it("puts a chair for each guest around the table", () => {
  const at = (shape: PlanTable["shape"], seats: number) =>
    chairsOf({ shape, seats });
  expect(at("SQUARE", 2).map(({ y }) => y)).toEqual([50, 50]);
  expect(at("RECTANGLE", 7).filter(({ y }) => y < 0)).toHaveLength(4);
  expect(at("RECTANGLE", 7).filter(({ y }) => y > 100)).toHaveLength(3);
  expect(at("ROUND", 4).map(({ turn }) => turn)).toEqual([0, 90, 180, 270]);
  expect(at("SQUARE", 1)).toHaveLength(1);
});

it("places tables that nobody placed yet, none on another", () => {
  const [hall] = roomsOf({
    rooms: [
      {
        name: "Hall",
        tables: Array.from({ length: 12 }, (_, index) => ({
          id: `${index}`,
          name: `${index + 1}`,
          seats: 4,
        })),
      },
    ],
  });
  const places = new Set(hall?.tables.map(({ x, y }) => `${x} ${y}`));
  expect(places.size).toBe(12);
  expect(hall?.tables[0]).toMatchObject({ shape: "SQUARE", name: "1" });
});

it("adds a table with the next number at a free place", () => {
  const rooms = [room("Hall", table("7")), room("Bar", table("B1"))];
  const added = newTable(rooms, rooms[0] as PlanRoom, "new", {
    shape: "ROUND",
  });
  expect(added).toMatchObject({ name: "8", seats: 4, shape: "ROUND" });
  expect(added).not.toMatchObject({ x: 20, y: 20 });
  // In a full room it covers as little as it can.
  const full = Array.from({ length: 200 }, (_, index) =>
    table(`${index}`, { x: (index % 20) * 5, y: Math.floor(index / 20) * 6 }),
  );
  expect(freePlace(table("x"), full, usual).y).toBeGreaterThan(70);
});

it("changes, moves and removes one table and leaves the others", () => {
  const rooms = [room("Hall", table("1"), table("2")), room("Bar")];
  expect(changeTable(rooms, "2", { seats: 10 })[0]?.tables).toMatchObject([
    { seats: 2 },
    { seats: 10 },
  ]);
  const moved = moveToRoom(rooms, "2", "Bar");
  expect(moved.map(({ tables }) => tables.map(({ key }) => key))).toEqual([
    ["1"],
    ["2"],
  ]);
  expect(withoutTable(rooms, "1")[0]?.tables).toHaveLength(1);
});

it("sends ids only for tables that the backend knows", () => {
  const rooms = [room(" Hall ", table("1"), table("2", { id: undefined }))];
  expect(roomsRequest(rooms, false)).toEqual([
    {
      name: "Hall",
      tables: [
        { id: "1", name: "1", seats: 2, shape: "SQUARE", x: 20, y: 20 },
        { name: "2", seats: 2, shape: "SQUARE", x: 20, y: 20 },
      ],
    },
  ]);
});

it("sends sizes to a backend that keeps them, or once one was changed", () => {
  const rooms = [room("Hall", table("1"))];
  expect(roomsRequest(rooms, true)).toMatchObject([
    { width: 100, height: 100, tables: [{ width: 100, height: 100 }] },
  ]);
  const wide = [room("Hall", table("1", { width: 150 }))];
  const [sent] = roomsRequest(wide, false);
  expect(sent).not.toHaveProperty("width");
  expect(sent?.tables).toMatchObject([{ width: 150, height: 100 }]);

  expect(keepsSizes({ rooms: [{ name: "Hall", tables: [] }] })).toBe(false);
  expect(keepsSizes({ rooms: [{ name: "Hall", ...usual }] })).toBe(true);
  expect(keepsSizes({})).toBe(true);
  // Another part of the page saves the rooms as they are.
  const read = {
    rooms: [{ name: "Hall", width: 150, height: 120, tables: [] }],
  };
  expect(setupOf(read).rooms).toEqual(read.rooms);
});

it("draws a table in percent of its usual size, never too small to read", () => {
  const four = { shape: "SQUARE", seats: 4 } as const;
  expect(sizeOf(four)).toEqual({ width: 168, height: 104 });
  expect(sizeOf({ ...four, width: 150, height: 200 })).toEqual({
    width: 252,
    height: 208,
  });
  expect(sizeOf({ ...four, width: 50, height: 50 })).toEqual({
    width: 84,
    height: 78,
  });
  expect(sizeOf({ shape: "ROUND", seats: 4, width: 150, height: 50 })).toEqual({
    width: 204,
    height: 204,
  });
});

it("steps to a full ten percent and stops at the limits", () => {
  const limits = tableLimits({ shape: "SQUARE", seats: 2 }, usual);
  expect(limits.least).toEqual({ width: 75, height: 75 });
  // 104 high three times is 312, and a usual room has 582.
  expect(limits.most).toEqual({ width: 300, height: 300 });
  expect(stepped({ width: 105, height: 100 }, 1, limits)).toEqual({
    width: 110,
    height: 110,
  });
  expect(stepped({ width: 80, height: 75 }, -1, limits)).toEqual({
    width: 75,
    height: 75,
  });
  expect(stepped(usual, 1, limits, ["width"])).toEqual({
    width: 110,
    height: 100,
  });
  // A long table is never wider than its room.
  expect(tableLimits({ shape: "RECTANGLE", seats: 10 }, usual).most.width).toBe(
    234,
  );
  const round = tableLimits({ shape: "ROUND", seats: 8 }, usual).most;
  expect(round.width).toBe(round.height);
});

it("sizes a table by its far corner while the near one stays", () => {
  const four = table("1", { seats: 4, x: 50, y: 50 });
  // Its near corner is at 311, 239.
  const larger = draggedTo(four, { x: 311 + 252, y: 239 + 156 }, usual);
  expect(larger).toMatchObject({ width: 150, height: 150 });
  expect((larger.x / 100) * 790 - 252 / 2).toBeCloseTo(311);
  expect((larger.y / 100) * 582 - 156 / 2).toBeCloseTo(239);
  // Not over the room's edge, and not to nothing.
  expect(draggedTo(four, { x: 5000, y: 5000 }, usual)).toMatchObject({
    width: 275,
    height: 300,
  });
  expect(draggedTo(four, { x: 0, y: 0 }, usual)).toMatchObject({
    width: 50,
    height: 75,
  });
  const round = draggedTo(
    table("2", { shape: "ROUND", seats: 4, x: 50, y: 50 }),
    { x: 327 + 204, y: 0 },
    usual,
  );
  expect(round).toMatchObject({ width: 150, height: 150 });
});

it("makes a room larger around tables that stay where they stand", () => {
  const rooms = [room("Hall", table("1", { x: 80, y: 40 })), room("Bar")];
  const [hall, bar] = resizeRoom(rooms, "Hall", { width: 200, height: 125 });
  expect(hall).toMatchObject({ width: 200, height: 125 });
  expect(hall?.tables).toMatchObject([{ x: 40, y: 32 }]);
  expect(bar).toBe(rooms[1]);
  // Back again, as long as the table fits.
  expect(cutOff(hall as PlanRoom, usual)).toBeUndefined();
  expect(cutOff(hall as PlanRoom, { width: 80, height: 100 })).toMatchObject({
    key: "1",
  });
  expect(
    resizeRoom([hall as PlanRoom], "Hall", usual)[0]?.tables[0],
  ).toMatchObject({ x: 80, y: 40 });
});

it("fits a large table into a smaller room that it is moved to", () => {
  const small = { ...room("Bar"), width: 50, height: 50 };
  const big = table("1", { seats: 10, shape: "RECTANGLE", width: 230 });
  const [, bar] = moveToRoom([room("Hall", big), small], "1", "Bar");
  const own = sizeOf(bar?.tables[0] as PlanTable);
  expect(own.width).toBeLessThanOrEqual(395);
  expect(own.height).toBeLessThanOrEqual(291);
});

it("says what keeps a plan from being saved", () => {
  expect(planProblem([room("Hall", table("1"))])).toBeUndefined();
  expect(
    planProblem([room("Hall", table("a")), room("Bar", table("A "))]),
  ).toMatchObject({ key: "A ", text: expect.stringContaining("Two tables") });
  expect(planProblem([room("Hall", table(" "))])).toMatchObject({ key: " " });
  expect(planProblem([room("Hall")])?.text).toContain("Hall has no table");
  expect(roomNameProblem("hall ", [room("Hall")])).toBe(
    "Another room has this name.",
  );
  expect(roomNameProblem(" ", [])).toBe("Give the room a name.");
});

it("keeps a category with one course", () => {
  const courses = [
    { name: "Starters", categoryIds: ["soup", "momo"] },
    { name: "Mains", categoryIds: [] },
  ];
  const ids = (at: number | undefined) =>
    giveCategory(courses, "momo", at).map(({ categoryIds }) => categoryIds);
  expect(ids(1)).toEqual([["soup"], ["momo"]]);
  expect(ids(undefined)).toEqual([["soup"], []]);
  expect(coursesProblem(courses)).toBeUndefined();
  expect(coursesProblem([...courses, { name: "mains", categoryIds: [] }])).toBe(
    "Two courses are called mains.",
  );
});

it("says when the service charge is added", () => {
  expect(chargeWords(undefined)).toContain("Off");
  expect(chargeWords({ percent: "18.00", fromGuests: 6 })).toBe(
    "18% by itself from 6 guests. Staff can add it to others.",
  );
  expect(chargeWords({ percent: "12.5" })).toBe("12.5%, when staff add it.");
});
