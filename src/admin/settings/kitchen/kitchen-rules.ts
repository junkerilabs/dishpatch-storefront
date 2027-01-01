import { z } from "zod";
import type {
  CategoryResponse,
  DeviceResponse,
  ItemResponse,
  KitchenSetupRequest,
  KitchenSetupResponse,
  StationRequest,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import type { ChipTone } from "@/components/admin/chip";
import { formatDate } from "@/lib/format";
import { dayWords } from "../../customers/customer-rules";
import { active, itemCount } from "../../menu/menu-rules";
import { ago } from "../../orders/order-rules";
import { problemText } from "../../problems";

// The words and rules of the Stations and Devices parts of Settings. The
// backend takes a kitchen's setup whole, so every change here is a function
// from the newest setup read to the one to save. An item's own station wins
// over its category's; one with neither shows on Expo only.

/** The backend's limits. */
export const stationsMax = 30;
export const stationNameMax = 40;
export const lateMax = 240;
export const earlyMax = 120;

export function setupOf(read: KitchenSetupResponse): KitchenSetupRequest {
  return {
    lateYellowMinutes: read.lateYellowMinutes ?? 0,
    lateRedMinutes: read.lateRedMinutes ?? 0,
    commentColor: read.commentColor,
    commentWords: read.commentWords ?? [],
    expoMarksReady: read.expoMarksReady,
    stations: (read.stations ?? []).map((station) => ({
      id: station.id,
      name: station.name ?? "",
      color: station.color ?? "",
      categoryIds: station.categoryIds ?? [],
      itemIds: station.itemIds ?? [],
      earlyMinutes: station.earlyMinutes ?? 0,
    })),
  };
}

export type Dish = { id: string; name: string; categoryId: string };
export type MenuPart = {
  id: string;
  name: string;
  description: string;
  dishes: Dish[];
};

/** What a location's kitchen makes: the shared menu and its own, in order. */
export function kitchenMenu(
  categories: readonly CategoryResponse[],
  itemsOf: (category: CategoryResponse) => readonly ItemResponse[],
  locationId: string,
): MenuPart[] {
  return active(categories).map((category) => ({
    id: category.id ?? "",
    name: category.name ?? "",
    description: category.description ?? "",
    dishes: active(itemsOf(category))
      .filter((item) => !item.locationId || item.locationId === locationId)
      .map((item) => ({
        id: item.id ?? "",
        name: item.name ?? "",
        categoryId: category.id ?? "",
      })),
  }));
}

type Kind = "categoryIds" | "itemIds";

const at = (setup: KitchenSetupRequest, kind: Kind, id: string) =>
  setup.stations.find((station) => station[kind].includes(id));

/** The station that makes a dish, by itself or through its category. */
export const makerOf = (setup: KitchenSetupRequest, dish: Dish) =>
  at(setup, "itemIds", dish.id) ?? at(setup, "categoryIds", dish.categoryId);

/** The station a whole category is at. */
export const categoryMaker = (setup: KitchenSetupRequest, id: string) =>
  at(setup, "categoryIds", id);

/** Someone else removed the station while this person was working on it. */
export class StationGone extends Error {}

/** Changes one station, and only that one. */
export function changeStation(
  setup: KitchenSetupRequest,
  stationId: string | undefined,
  change: (station: StationRequest) => StationRequest,
): KitchenSetupRequest {
  if (!setup.stations.some((station) => station.id === stationId))
    throw new StationGone();
  return {
    ...setup,
    stations: setup.stations.map((station) =>
      station.id === stationId ? change(station) : station,
    ),
  };
}

/** Takes a category or an item off the station it is at. */
const release = (
  setup: KitchenSetupRequest,
  kind: Kind,
  id: string,
): KitchenSetupRequest => ({
  ...setup,
  stations: setup.stations.map((station) => ({
    ...station,
    [kind]: station[kind].filter((other) => other !== id),
  })),
});

/** Gives a category or an item to one station, away from any other. */
export const assign = (
  setup: KitchenSetupRequest,
  kind: Kind,
  id: string,
  stationId: string | undefined,
) =>
  changeStation(release(setup, kind, id), stationId, (station) => ({
    ...station,
    [kind]: [...station[kind], id],
  }));

/** One box ticked or cleared in "Choose items": a whole category, or a dish. */
export type Choice = { part: MenuPart; dish?: Dish; on: boolean };

/** Whether the box is ticked: the station makes it. */
export const isMade = (
  setup: KitchenSetupRequest,
  stationId: string | undefined,
  { part, dish }: Omit<Choice, "on">,
) =>
  (dish ? makerOf(setup, dish) : categoryMaker(setup, part.id))?.id ===
  stationId;

function choose(
  setup: KitchenSetupRequest,
  stationId: string | undefined,
  { part, dish, on }: Choice,
): KitchenSetupRequest {
  if (dish) {
    // With its category here, a dish only has to lose the station of its own.
    const viaCategory = categoryMaker(setup, part.id)?.id === stationId;
    return on && !viaCategory
      ? assign(setup, "itemIds", dish.id, stationId)
      : release(setup, "itemIds", dish.id);
  }
  if (!on) return release(setup, "categoryIds", part.id);
  // The dishes that were here one by one now come with their category.
  const own = new Set(part.dishes.map(({ id }) => id));
  return changeStation(
    assign(setup, "categoryIds", part.id, stationId),
    stationId,
    (station) => ({
      ...station,
      itemIds: station.itemIds.filter((id) => !own.has(id)),
    }),
  );
}

/** The setup with every choice made, in the order they were made. */
export function withChoices(
  setup: KitchenSetupRequest,
  stationId: string | undefined,
  choices: readonly Choice[],
) {
  // Also when nothing was chosen, so a removed station is always noticed.
  return choices.reduce(
    (made, choice) => choose(made, stationId, choice),
    changeStation(setup, stationId, (station) => station),
  );
}

/** Adds a choice to the ones made. Ticking and clearing a box leaves nothing. */
export function nextChoices(
  setup: KitchenSetupRequest,
  stationId: string | undefined,
  choices: readonly Choice[],
  choice: Choice,
): Choice[] {
  const others = choices.filter(
    ({ part, dish }) =>
      (dish?.id ?? part.id) !== (choice.dish?.id ?? choice.part.id),
  );
  const without = withChoices(setup, stationId, others);
  return isMade(without, stationId, choice) === choice.on
    ? others
    : [...others, choice];
}

const namesShown = 3;

/**
 * What a station makes, as on the board: "Noodles · 5 items, Thukpa", and
 * where the single dishes are from: "1 item picked from Soups".
 */
export function madeWords(
  setup: KitchenSetupRequest,
  station: StationRequest,
  menu: readonly MenuPart[],
) {
  const whole = menu.filter(({ id }) => station.categoryIds.includes(id));
  const picked = menu.flatMap((part) =>
    part.dishes
      .filter(({ id }) => station.itemIds.includes(id))
      .map((dish) => ({ dish, part })),
  );
  const names = picked.slice(0, namesShown).map(({ dish }) => dish.name);
  const more = picked.length - names.length;
  const from = [...new Set(picked.map(({ part }) => part.name))];
  return {
    makes: [
      ...whole.map(
        (part) =>
          `${part.name} · ${itemCount(
            part.dishes.filter(
              (dish) => makerOf(setup, dish)?.id === station.id,
            ).length,
          )}`,
      ),
      ...names,
      ...(more > 0 ? [`${more} more`] : []),
    ].join(", "),
    about:
      picked.length > 0
        ? `${itemCount(picked.length)} picked from ${from.join(", ")}`
        : whole.length === 1
          ? whole[0].description
          : "",
  };
}

export type Left = { part: MenuPart; dish?: Dish };

/**
 * What no station makes. A category with nothing at a station is one row,
 * so a whole menu is given out in a few presses.
 */
export function leftOver(
  setup: KitchenSetupRequest,
  menu: readonly MenuPart[],
): { count: number; rows: Left[] } {
  const parts = menu.map((part) => ({
    part,
    dishes: part.dishes.filter((dish) => !makerOf(setup, dish)),
  }));
  return {
    count: parts.reduce((sum, { dishes }) => sum + dishes.length, 0),
    rows: parts.flatMap(({ part, dishes }): Left[] =>
      dishes.length > 0 && dishes.length === part.dishes.length
        ? [{ part }]
        : dishes.map((dish) => ({ part, dish })),
    ),
  };
}

/** The boards' station colours first, then others that stand apart. */
const colors = [
  "#b3261e",
  "#1b3e8a",
  "#1e7a46",
  "#c2580f",
  "#6b2fa0",
  "#0b6e75",
  "#a3195b",
  "#6b4a00",
];

/** A colour for a new station that no other one has yet. */
export function freeColor(setup: KitchenSetupRequest) {
  const taken = new Set(setup.stations.map(({ color }) => color));
  return colors.find((color) => !taken.has(color)) ?? colors[0];
}

/** Why a station cannot be called this, or nothing. */
export function nameProblem(
  setup: KitchenSetupRequest,
  stationId: string | undefined,
  name: string,
) {
  const wanted = name.trim().toLowerCase();
  if (!wanted) return "Give the station a name.";
  return setup.stations.some(
    (station) =>
      station.id !== stationId && station.name.trim().toLowerCase() === wanted,
  )
    ? "Another station has this name."
    : undefined;
}

/** Minutes as typed, where nothing means none; undefined for a wrong one. */
export function typedEarly(typed: string) {
  const text = typed.trim();
  if (!/^\d{0,3}$/.test(text)) return undefined;
  const early = Number(text);
  return early <= earlyMax ? early : undefined;
}

const minutes = z
  .number({ error: `Enter whole minutes, from 1 to ${lateMax}.` })
  .int("Enter whole minutes.")
  .min(1, "Enter at least 1 minute.")
  .max(lateMax, `Enter at most ${lateMax} minutes.`);
export const lateSchema = z
  .object({ lateYellowMinutes: minutes, lateRedMinutes: minutes })
  .refine((late) => late.lateYellowMinutes < late.lateRedMinutes, {
    path: ["lateRedMinutes"],
    message: "Red has to come after yellow.",
  });
export type LateValues = z.infer<typeof lateSchema>;

/** What to tell the person when the backend refuses a change. */
export function kitchenProblem(error: unknown): string {
  if (error instanceof StationGone)
    return "Someone else removed this station a moment ago.";
  if (error instanceof ApiProblem) {
    if (error.status === 412 || error.code === "STALE_VERSION")
      return "Someone else changed the kitchen a moment ago. The newer version is loaded; try again.";
    if (error.code === "KITCHEN_SETUP_INVALID")
      return "The kitchen or the menu changed while you were doing this. The newer version is loaded; try again.";
  }
  return problemText(error);
}

export const deviceKinds: Record<
  NonNullable<DeviceResponse["kind"]>,
  string
> = {
  TILL: "Till",
  KITCHEN: "Kitchen screen",
  TILL_LINK: "Link to another till",
  ORDER_READER: "Email reader",
};

/**
 * A device that is on signs in again before its 15 minutes are over. One
 * that has been silent for longer than this is off or has no connection.
 */
const silentAfterMs = 20 * 60_000;

/** "Dec 12", or "Yesterday, 9:58 PM" with the time. */
export function deviceDay(
  instant: string | undefined,
  now: number,
  timeZone: string | undefined,
  withTime = false,
) {
  const zone =
    timeZone ?? new Intl.DateTimeFormat("en-US").resolvedOptions().timeZone;
  const day = dayWords(instant, new Date(now), zone);
  if (!withTime) return day;
  const time = formatDate(instant, zone, {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${day}, ${time}`;
}

/** When a device last signed in, and whether that is worth a look. */
export function lastSeen(
  device: DeviceResponse,
  now: number,
  timeZone: string | undefined,
): { label: string; tone: ChipTone } {
  if (!device.lastSeenAt) return { label: "Not yet", tone: "warn" };
  const silent = now - Date.parse(device.lastSeenAt);
  if (silent < 2 * 60_000) return { label: "Now", tone: "ok" };
  if (silent <= silentAfterMs)
    return { label: ago(device.lastSeenAt, now), tone: "ok" };
  return {
    label: deviceDay(device.lastSeenAt, now, timeZone, true),
    tone: "warn",
  };
}
