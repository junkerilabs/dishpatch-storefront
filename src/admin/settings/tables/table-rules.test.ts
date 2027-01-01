import { expect, it } from "vitest";
import {
  chairsOf,
  changeTable,
  chargeWords,
  coursesProblem,
  freePlace,
  giveCategory,
  moveToRoom,
  newTable,
  onPlan,
  type PlanRoom,
  type PlanTable,
  planProblem,
  roomNameProblem,
  roomsOf,
  roomsRequest,
  sizeOf,
  withoutTable,
} from "./table-rules";

const table = (name: string, more: Partial<PlanTable> = {}): PlanTable => ({
  key: name,
  id: name,
  name,
  seats: 2,
  shape: "SQUARE",
  x: 20,
  y: 20,
  ...more,
});
const room = (name: string, ...tables: PlanTable[]): PlanRoom => ({
  key: name,
  name,
  tables,
});

it("keeps all of a table on the plan", () => {
  const long = { shape: "RECTANGLE", seats: 10 } as const;
  expect(onPlan(long, { x: -5, y: 200 })).toEqual({ x: 23, y: 88 });
  expect(onPlan(long, { x: 50.4, y: 50 })).toEqual({ x: 50, y: 50 });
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
  const added = newTable(rooms, rooms[0] as PlanRoom, "ROUND", "new");
  expect(added).toMatchObject({ name: "8", seats: 4, shape: "ROUND" });
  expect(added).not.toMatchObject({ x: 20, y: 20 });
  // In a full room it covers as little as it can.
  const full = Array.from({ length: 200 }, (_, index) =>
    table(`${index}`, { x: (index % 20) * 5, y: Math.floor(index / 20) * 6 }),
  );
  expect(freePlace(table("x"), full).y).toBeGreaterThan(70);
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
  expect(roomsRequest(rooms)).toEqual([
    {
      name: "Hall",
      tables: [
        { id: "1", name: "1", seats: 2, shape: "SQUARE", x: 20, y: 20 },
        { name: "2", seats: 2, shape: "SQUARE", x: 20, y: 20 },
      ],
    },
  ]);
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
