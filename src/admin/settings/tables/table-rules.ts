import type {
  DiningCourseRequest,
  DiningServiceChargeRequest,
  DiningSetupRequest,
  DiningSetupResponse,
  DiningTableRequest,
  DiningTableResponse,
} from "@/api/generated/model";
import { problemText } from "../../problems";

// The words and rules of the Tables part of Settings. The backend takes a
// location's rooms, tables and courses whole, so every change here is a
// function from the newest setup read to the one to save.

/** The backend's limits. */
export const roomsMax = 50;
export const tablesMax = 300;
export const coursesMax = 15;
export const seatsMax = 99;
export const roomNameMax = 40;
export const tableNameMax = 30;
export const courseNameMax = 30;
export const minutesMax = 1440;

export type Shape = NonNullable<DiningTableResponse["shape"]>;

export const shapes: readonly { value: Shape; label: string }[] = [
  { value: "SQUARE", label: "Square" },
  { value: "ROUND", label: "Round" },
  { value: "RECTANGLE", label: "Long" },
];

/** A table on the plan. `key` stays while it has no id yet. */
export type PlanTable = {
  key: string;
  id?: string;
  name: string;
  seats: number;
  shape: Shape;
  /** Where its middle is, in hundredths of the plan. */
  x: number;
  y: number;
};
export type PlanRoom = { key: string; name: string; tables: PlanTable[] };

/** The plan's own size. Tables have theirs in the same measure. */
export const plan = { width: 790, height: 582 };

/** The same sizes as on the till, so that what fits here fits there. */
export function sizeOf({ shape, seats }: Pick<PlanTable, "shape" | "seats">) {
  if (shape === "ROUND") {
    const side = seats > 6 ? 168 : 136;
    return { width: side, height: side };
  }
  if (seats <= 2) return { width: 104, height: 104 };
  const pairs = Math.min(5, Math.ceil(seats / 2));
  return {
    width: pairs === 2 ? 168 : 54 * pairs + 54,
    height: shape === "RECTANGLE" || pairs > 2 ? 116 : 104,
  };
}

/**
 * Where a table's chairs stand: the middle of each, in percent of the table,
 * and how far it is turned. Two sit across from each other, more along the
 * long sides, and a round table has them all around.
 */
export function chairsOf(table: Pick<PlanTable, "shape" | "seats">) {
  const { width, height } = sizeOf(table);
  // How far a chair's middle is from the edge, in units of the plan.
  const gap = 9;
  const across = (gap / width) * 100;
  const down = (gap / height) * 100;
  if (table.shape === "ROUND")
    return Array.from({ length: table.seats }, (_, index) => {
      const turn = (360 / table.seats) * index;
      const angle = (turn * Math.PI) / 180;
      return {
        x: 50 + Math.sin(angle) * (50 + across),
        y: 50 - Math.cos(angle) * (50 + down),
        turn,
      };
    });
  if (table.seats <= 2)
    return [
      { x: -across, y: 50, turn: 90 },
      { x: 100 + across, y: 50, turn: 90 },
    ].slice(0, table.seats);
  const top = Math.ceil(table.seats / 2);
  const row = (count: number, y: number) =>
    Array.from({ length: count }, (_, index) => ({
      x: (100 / (count + 1)) * (index + 1),
      y,
      turn: 0,
    }));
  return [...row(top, -down), ...row(table.seats - top, 100 + down)];
}

const between = (least: number, value: number, most: number) =>
  Math.min(Math.max(value, least), most);

/** The nearest place where all of a table is on the plan. */
export function onPlan(
  table: Pick<PlanTable, "shape" | "seats">,
  { x, y }: { x: number; y: number },
) {
  const { width, height } = sizeOf(table);
  const side = (width / 2 / plan.width) * 100 + 2;
  const top = (height / 2 / plan.height) * 100 + 2;
  return {
    x: Math.round(between(side, x, 100 - side)),
    y: Math.round(between(top, y, 100 - top)),
  };
}

type Placed = Pick<PlanTable, "shape" | "seats" | "x" | "y">;

/** How much of the floor two tables would share, with room for the chairs. */
function shared(a: Placed, b: Placed) {
  const [one, other] = [sizeOf(a), sizeOf(b)];
  const across =
    (one.width + other.width) / 2 +
    24 -
    Math.abs(a.x - b.x) * (plan.width / 100);
  const down =
    (one.height + other.height) / 2 +
    24 -
    Math.abs(a.y - b.y) * (plan.height / 100);
  return across > 0 && down > 0 ? across * down : 0;
}

/**
 * The first place, row by row, where a table stands on no other. In a full
 * room it is where it covers the least, and staff move it by hand.
 */
export function freePlace(
  table: Pick<PlanTable, "shape" | "seats">,
  others: readonly Placed[],
) {
  let best = { x: 50, y: 50, covers: Number.POSITIVE_INFINITY };
  for (let y = 0; y <= 100; y += 3)
    for (let x = 0; x <= 100; x += 3) {
      const at = onPlan(table, { x, y });
      const covers = others.reduce(
        (sum, other) => sum + shared({ ...table, ...at }, other),
        0,
      );
      if (covers < best.covers) best = { ...at, covers };
      if (covers === 0) return at;
    }
  return { x: best.x, y: best.y };
}

/** The rooms as the plan shows them. What has no place yet gets a free one. */
export const roomsOf = ({ rooms = [] }: DiningSetupResponse): PlanRoom[] =>
  rooms.map(({ name = "", tables = [] }, index) => {
    const placed: PlanTable[] = [];
    for (const { id, name: own = "", seats = 1, shape, x, y } of tables) {
      const table = { shape: shape ?? "SQUARE", seats };
      placed.push({
        key: id ?? `${index}-${placed.length}`,
        id,
        name: own,
        ...table,
        ...(x === undefined || y === undefined
          ? freePlace(table, placed)
          : { x, y }),
      });
    }
    return { key: `${index}-${name}`, name, tables: placed };
  });

const requestOf = ({
  id,
  name,
  seats,
  shape,
  x,
  y,
}: PlanTable): DiningTableRequest => ({
  ...(id ? { id } : {}),
  name: name.trim(),
  seats,
  shape,
  x,
  y,
});

export const roomsRequest = (rooms: readonly PlanRoom[]) =>
  rooms.map(({ name, tables }) => ({
    name: name.trim(),
    tables: tables.map(requestOf),
  }));

export function setupOf(read: DiningSetupResponse): DiningSetupRequest {
  const { service, serviceCharge } = read;
  return {
    tablesOn: read.tablesOn ?? false,
    rooms: (read.rooms ?? []).map(({ name = "", tables = [] }) => ({
      name,
      tables: tables.map(({ name: own = "", seats = 1, ...table }) => ({
        ...table,
        name: own,
        seats,
      })),
    })),
    courses: (read.courses ?? []).map(
      ({ id, name = "", categoryIds = [] }) => ({
        id,
        name,
        categoryIds,
      }),
    ),
    ...(service ? { service } : {}),
    ...(serviceCharge?.percent
      ? { serviceCharge: { ...serviceCharge, percent: serviceCharge.percent } }
      : {}),
  };
}

/** The next number that no table has: 13 after 12. */
export function nextName(rooms: readonly PlanRoom[]) {
  const numbers = rooms.flatMap(({ tables }) =>
    tables.flatMap(({ name }) => (/^\d+$/.test(name) ? Number(name) : [])),
  );
  return `${Math.max(0, ...numbers) + 1}`;
}

/** "Patio 1" for a room whose tables start with its name, else a number. */
export function newTable(
  rooms: readonly PlanRoom[],
  room: PlanRoom,
  shape: Shape,
  key: string,
  seats = shape === "RECTANGLE" ? 6 : 4,
): PlanTable {
  return {
    key,
    name: nextName(rooms),
    seats,
    shape,
    ...freePlace({ shape, seats }, room.tables),
  };
}

/** Changes one table, in whichever room it is. */
export const changeTable = (
  rooms: readonly PlanRoom[],
  key: string,
  change: Partial<PlanTable>,
): PlanRoom[] =>
  rooms.map((room) => ({
    ...room,
    tables: room.tables.map((table) => {
      if (table.key !== key) return table;
      const next = { ...table, ...change };
      return { ...next, ...onPlan(next, next) };
    }),
  }));

/** Gives a table to another room, at a free place there. */
export function moveToRoom(
  rooms: readonly PlanRoom[],
  key: string,
  roomKey: string,
): PlanRoom[] {
  const table = rooms
    .flatMap(({ tables }) => tables)
    .find((t) => t.key === key);
  if (!table) return [...rooms];
  return withoutTable(rooms, key).map((room) =>
    room.key === roomKey
      ? {
          ...room,
          tables: [
            ...room.tables,
            { ...table, ...freePlace(table, room.tables) },
          ],
        }
      : room,
  );
}

export const withoutTable = (
  rooms: readonly PlanRoom[],
  key: string,
): PlanRoom[] =>
  rooms.map((room) => ({
    ...room,
    tables: room.tables.filter((table) => table.key !== key),
  }));

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** Why the plan can't be saved as it is, with the table it is about. */
export function planProblem(
  rooms: readonly PlanRoom[],
): { text: string; key?: string } | undefined {
  const tables = rooms.flatMap((room) => room.tables);
  const nameless = tables.find(({ name }) => !name.trim());
  if (nameless) return { text: "Give every table a name.", key: nameless.key };
  const twin = tables.find((table, index) =>
    tables.slice(0, index).some(({ name }) => same(name, table.name)),
  );
  if (twin)
    return {
      text: `Two tables are called ${twin.name.trim()}. Give one another name.`,
      key: twin.key,
    };
  if (tables.length > tablesMax)
    return { text: `A location can have ${tablesMax} tables.` };
  const empty = rooms.find((room) => room.tables.length === 0);
  return empty
    ? { text: `${empty.name} has no table. Add one, or remove the room.` }
    : undefined;
}

/** Why a name for a room is not taken. */
export const roomNameProblem = (
  name: string,
  others: readonly PlanRoom[],
): string | undefined =>
  !name.trim()
    ? "Give the room a name."
    : others.some((room) => same(room.name, name))
      ? "Another room has this name."
      : undefined;

/** Why the courses can't be saved as they are. */
export function coursesProblem(
  courses: readonly DiningCourseRequest[],
): string | undefined {
  if (courses.some(({ name }) => !name.trim()))
    return "Give every course a name.";
  const twin = courses.find((course, index) =>
    courses.slice(0, index).some(({ name }) => same(name, course.name)),
  );
  return twin && `Two courses are called ${twin.name.trim()}.`;
}

/** Gives a category to one course, away from any other; none for no course. */
export const giveCategory = (
  courses: readonly DiningCourseRequest[],
  categoryId: string,
  at: number | undefined,
): DiningCourseRequest[] =>
  courses.map((course, index) => {
    const rest = course.categoryIds.filter((id) => id !== categoryId);
    return {
      ...course,
      categoryIds: index === at ? [...rest, categoryId] : rest,
    };
  });

/** "18% from 6 guests", as the switch for it says. */
export const chargeWords = (charge: DiningServiceChargeRequest | undefined) =>
  !charge
    ? "Off. Staff can't add one."
    : charge.fromGuests
      ? `${Number(charge.percent)}% by itself from ${charge.fromGuests} guests. Staff can add it to others.`
      : `${Number(charge.percent)}%, when staff add it.`;

/** Somebody else changed the rooms while this plan was open. */
export class PlanChanged extends Error {}

/** Why the backend refused, in this page's words. */
export function tablesProblem(error: unknown) {
  if (error instanceof PlanChanged)
    return "Someone else changed the rooms while you did. Press Undo until this goes away, or load the page again, and make your change once more.";
  return problemText(error);
}
