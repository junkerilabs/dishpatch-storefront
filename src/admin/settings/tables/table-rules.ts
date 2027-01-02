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

/** In percent of the usual size. A plan of a larger room is too coarse. */
const tableSizes = { least: 50, most: 300 };
const roomSizes = { least: 50, most: 200 };

export type Shape = NonNullable<DiningTableResponse["shape"]>;

export const shapes: readonly { value: Shape; label: string }[] = [
  { value: "SQUARE", label: "Square" },
  { value: "ROUND", label: "Round" },
  { value: "RECTANGLE", label: "Long" },
];

/** How large a table or a room is drawn, in percent of its usual size. */
export type Size = { width: number; height: number };
const usual: Size = { width: 100, height: 100 };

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
} & Size;
export type PlanRoom = Size & {
  key: string;
  name: string;
  tables: PlanTable[];
};

/** A room's usual size. Tables have theirs in the same measure. */
export const plan = { width: 790, height: 582 };

/** The size of a room's plan. */
export const floorOf = ({ width, height }: Size) => ({
  width: (plan.width * width) / 100,
  height: (plan.height * height) / 100,
});

/** Any smaller, and what the till writes on a table has no room there. */
const leastSide = 78;

type Looks = Pick<PlanTable, "shape" | "seats">;

/** How large a table is until somebody changes it: more seats, a longer one. */
function usualOf({ shape, seats }: Looks) {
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

/** The same sizes as on the till, so that what fits here fits there. */
export function sizeOf(table: Looks & Partial<Size>) {
  const own = usualOf(table);
  const { width: across = 100, height: down = 100 } = table;
  const width = Math.max(leastSide, (own.width * across) / 100);
  return {
    width,
    height:
      table.shape === "ROUND"
        ? width
        : Math.max(leastSide, (own.height * down) / 100),
  };
}

/**
 * Where a table's chairs stand: the middle of each, in percent of the table,
 * and how far it is turned. Two sit across from each other, more along the
 * long sides, and a round table has them all around.
 */
export function chairsOf(table: Looks & Partial<Size>) {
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
  table: Looks & Partial<Size>,
  { x, y }: { x: number; y: number },
  room: Size,
) {
  const { width, height } = sizeOf(table);
  const floor = floorOf(room);
  const side = (width / 2 / floor.width) * 100 + 200 / room.width;
  const top = (height / 2 / floor.height) * 100 + 200 / room.height;
  return {
    x: Math.round(between(side, x, 100 - side)),
    y: Math.round(between(top, y, 100 - top)),
  };
}

/** The smallest and the largest that a table can be in its room. */
export function tableLimits(table: Looks, room: Size) {
  const own = usualOf(table);
  const floor = floorOf(room);
  const least = (side: number) =>
    Math.max(tableSizes.least, Math.ceil((leastSide / side) * 100));
  const most = (side: number, space: number) =>
    Math.min(tableSizes.most, Math.floor(((space * 0.96) / side) * 100));
  const across = most(own.width, floor.width);
  const down = most(own.height, floor.height);
  const round = table.shape === "ROUND";
  return {
    least: { width: least(own.width), height: least(own.height) },
    most: {
      width: round ? Math.min(across, down) : across,
      height: round ? Math.min(across, down) : down,
    },
  };
}
export const roomLimits = {
  least: { width: roomSizes.least, height: roomSizes.least },
  most: { width: roomSizes.most, height: roomSizes.most },
};
export type Limits = typeof roomLimits;

/** One step larger or smaller, to a full ten percent, or as far as it goes. */
export function stepped(
  size: Size,
  by: 1 | -1,
  { least, most }: Limits,
  sides: readonly (keyof Size)[] = ["width", "height"],
): Size {
  const next = { width: size.width, height: size.height };
  for (const side of sides) {
    const ten =
      by > 0 ? Math.floor(size[side] / 10) + 1 : Math.ceil(size[side] / 10) - 1;
    const to = between(least[side], ten * 10, most[side]);
    // At its limit, or past it from before, it stays as it is.
    if ((to - size[side]) * by > 0) next[side] = to;
  }
  return next;
}

/**
 * A table whose far corner is dragged to a place, in the plan's measure, while
 * the other corner stays. It goes in steps of five percent, and not over the
 * room's edge.
 */
export function draggedTo(
  table: PlanTable,
  corner: { x: number; y: number },
  room: Size,
): PlanTable {
  const own = usualOf(table);
  const now = sizeOf(table);
  const floor = floorOf(room);
  const { least, most } = tableLimits(table, room);
  const left = (table.x / 100) * floor.width - now.width / 2;
  const top = (table.y / 100) * floor.height - now.height / 2;
  const percentOf = (side: keyof Size, length: number, space: number) =>
    between(
      least[side],
      Math.round(Math.min(length, space) / own[side] / 0.05) * 5,
      most[side],
    );
  let width = percentOf("width", corner.x - left, floor.width * 0.98 - left);
  let height = percentOf("height", corner.y - top, floor.height * 0.98 - top);
  if (table.shape === "ROUND")
    width = height = percentOf(
      "width",
      Math.max(corner.x - left, corner.y - top),
      Math.min(floor.width * 0.98 - left, floor.height * 0.98 - top),
    );
  const next = { ...table, width, height };
  const size = sizeOf(next);
  return {
    ...next,
    x: ((left + size.width / 2) / floor.width) * 100,
    y: ((top + size.height / 2) / floor.height) * 100,
  };
}

/** A table at its place, no larger than its room takes. */
function fitted(table: PlanTable, room: Size): PlanTable {
  const { most } = tableLimits(table, room);
  const next = {
    ...table,
    width: Math.min(table.width, most.width),
    height: Math.min(table.height, most.height),
  };
  return { ...next, ...onPlan(next, next, room) };
}

/** The first table that a room of this size would cut off. */
export const cutOff = (room: PlanRoom, size: Size): PlanTable | undefined => {
  const [now, next] = [floorOf(room), floorOf(size)];
  return room.tables.find((table) => {
    const { width, height } = sizeOf(table);
    return (
      (table.x / 100) * now.width + width / 2 > next.width - 4 ||
      (table.y / 100) * now.height + height / 2 > next.height - 4
    );
  });
};

/** Makes a room larger or smaller at its right and lower side only. */
export const resizeRoom = (
  rooms: readonly PlanRoom[],
  key: string,
  { width, height }: Size,
): PlanRoom[] =>
  rooms.map((room) =>
    room.key === key
      ? {
          ...room,
          width,
          height,
          tables: room.tables.map((table) => ({
            ...table,
            x: (table.x * room.width) / width,
            y: (table.y * room.height) / height,
          })),
        }
      : room,
  );

type Placed = Looks & Partial<Size> & { x: number; y: number };

/** How much of the floor two tables would share, with room for the chairs. */
function shared(a: Placed, b: Placed, room: Size) {
  const [one, other, floor] = [sizeOf(a), sizeOf(b), floorOf(room)];
  const across =
    (one.width + other.width) / 2 +
    24 -
    Math.abs(a.x - b.x) * (floor.width / 100);
  const down =
    (one.height + other.height) / 2 +
    24 -
    Math.abs(a.y - b.y) * (floor.height / 100);
  return across > 0 && down > 0 ? across * down : 0;
}

/**
 * The first place, row by row, where a table stands on no other. In a full
 * room it is where it covers the least, and staff move it by hand.
 */
export function freePlace(
  table: Looks & Partial<Size>,
  others: readonly Placed[],
  room: Size,
) {
  let best = { x: 50, y: 50, covers: Number.POSITIVE_INFINITY };
  for (let y = 0; y <= 100; y += 3)
    for (let x = 0; x <= 100; x += 3) {
      const at = onPlan(table, { x, y }, room);
      const covers = others.reduce(
        (sum, other) => sum + shared({ ...table, ...at }, other, room),
        0,
      );
      if (covers < best.covers) best = { ...at, covers };
      if (covers === 0) return at;
    }
  return { x: best.x, y: best.y };
}

/** The rooms as the plan shows them. What has no place yet gets a free one. */
export const roomsOf = ({ rooms = [] }: DiningSetupResponse): PlanRoom[] =>
  rooms.map(({ name = "", tables = [], ...drawn }, index) => {
    const room = { ...usual, ...drawn };
    const placed: PlanTable[] = [];
    for (const {
      id,
      name: own = "",
      seats = 1,
      shape,
      x,
      y,
      ...size
    } of tables) {
      const table = { shape: shape ?? "SQUARE", seats, ...usual, ...size };
      placed.push({
        key: id ?? `${index}-${placed.length}`,
        id,
        name: own,
        ...table,
        ...(x === undefined || y === undefined
          ? freePlace(table, placed, room)
          : { x, y }),
      });
    }
    return { key: `${index}-${name}`, name, ...room, tables: placed };
  });

/** Whether the backend keeps sizes. One from before says none. */
export const keepsSizes = ({ rooms = [] }: DiningSetupResponse) =>
  rooms.every(({ width }) => width !== undefined);

/** The usual size is not worth a word to a backend that may not know it. */
const sizeIn = ({ width, height }: Size, known: boolean): Partial<Size> =>
  known || width !== 100 || height !== 100 ? { width, height } : {};

const requestOf = (
  { id, name, seats, shape, x, y, ...size }: PlanTable,
  known: boolean,
): DiningTableRequest => ({
  ...(id ? { id } : {}),
  name: name.trim(),
  seats,
  shape,
  x: Math.round(x),
  y: Math.round(y),
  ...sizeIn(size, known),
});

/** `known` when the saved rooms have sizes, which a save then has to repeat. */
export const roomsRequest = (rooms: readonly PlanRoom[], known: boolean) =>
  rooms.map(({ name, tables, ...size }) => ({
    name: name.trim(),
    ...sizeIn(size, known),
    tables: tables.map((table) => requestOf(table, known)),
  }));

export function setupOf(read: DiningSetupResponse): DiningSetupRequest {
  const { service, serviceCharge } = read;
  return {
    tablesOn: read.tablesOn ?? false,
    rooms: (read.rooms ?? []).map(({ name = "", tables = [], ...size }) => ({
      ...size,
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

/** A room with nothing in it. */
export const newRoom = (key: string, name: string): PlanRoom => ({
  key,
  name,
  ...usual,
  tables: [],
});

/** A table with the next number at a free place, like another one or a usual one. */
export function newTable(
  rooms: readonly PlanRoom[],
  room: PlanRoom,
  key: string,
  {
    shape,
    seats = shape === "RECTANGLE" ? 6 : 4,
    ...size
  }: {
    shape: Shape;
    seats?: number;
  } & Partial<Size>,
): PlanTable {
  const { width, height } = { ...usual, ...size };
  const table = { seats, shape, width, height };
  return {
    key,
    name: nextName(rooms),
    ...table,
    ...freePlace(table, room.tables, room),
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
      return fitted({ ...table, ...change }, room);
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
  return withoutTable(rooms, key).map((room) => {
    if (room.key !== roomKey) return room;
    const own = fitted(table, room);
    const place = freePlace(own, room.tables, room);
    return { ...room, tables: [...room.tables, { ...own, ...place }] };
  });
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
