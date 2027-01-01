import type {
  OrderSummaryResponse,
  PrinterResponse,
  PrinterSettingsDocument,
} from "@/api/generated/model";
import { formatDate } from "@/lib/format";
import { stageOf } from "./order-rules";

// What the orders screen tells the kitchen without being asked: a sound for
// a new order, whether online orders are paused, and the printer's state.

/** The orders the kitchen has not started on. */
export const newOrderIds = (orders: readonly OrderSummaryResponse[]) =>
  orders.flatMap((order) =>
    order.id && stageOf(order) === "new" ? [order.id] : [],
  );

/** The tab's title with the count of new orders in front: "(2) Orders". */
export function titleWithCount(title: string, count: number) {
  const plain = title.replace(/^\(\d+\) /, "");
  return count > 0 ? `(${count}) ${plain}` : plain;
}

const rungKey = "dp-orders-rung";
const rungKept = 200;

/**
 * Of these orders, the ones no tab has sounded for yet. They are written
 * down in the same step, so each order sounds in one tab only.
 */
export function takeUnrung(ids: readonly string[], storage: Storage) {
  let rung: string[] = [];
  try {
    const saved = JSON.parse(storage.getItem(rungKey) ?? "[]");
    if (Array.isArray(saved))
      rung = saved.filter((id) => typeof id === "string");
  } catch {
    // Unreadable: start again.
  }
  const fresh = ids.filter((id) => !rung.includes(id));
  if (fresh.length > 0)
    try {
      storage.setItem(
        rungKey,
        JSON.stringify([...rung, ...fresh].slice(-rungKept)),
      );
    } catch {
      // Storage is full or off: this tab still sounds.
    }
  return fresh;
}

/** The same, with the browser's lock held so two tabs cannot both take one. */
export async function claimUnrung(ids: readonly string[]) {
  if (ids.length === 0) return [];
  const take = () => takeUnrung(ids, localStorage);
  return navigator.locks ? navigator.locks.request(rungKey, take) : take();
}

export type PauseChoice = "30m" | "1h" | "today";
export const pauseChoices: readonly [PauseChoice, string][] = [
  ["30m", "30 minutes"],
  ["1h", "1 hour"],
  ["today", "Rest of today"],
];

/** How many seconds of the day have passed in a time zone. */
function secondsIntoDay(now: Date, timeZone: string | undefined) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(now);
  const part = (type: string) =>
    Number(parts.find((entry) => entry.type === type)?.value ?? 0);
  return part("hour") * 3600 + part("minute") * 60 + part("second");
}

/**
 * When a pause ends. "Rest of today" runs to tonight's closing time where
 * the location is open, and otherwise to midnight in the location's time.
 */
export function pauseUntil(
  choice: PauseChoice,
  now: Date,
  location: { timeZone?: string; openNow?: boolean; nextClosing?: string },
) {
  if (choice === "30m") return new Date(now.getTime() + 30 * 60_000);
  if (choice === "1h") return new Date(now.getTime() + 60 * 60_000);
  const closing = location.nextClosing
    ? new Date(location.nextClosing)
    : undefined;
  if (
    location.openNow &&
    closing &&
    closing.getTime() > now.getTime() &&
    closing.getTime() - now.getTime() <= 24 * 3600_000
  )
    return closing;
  let zone = location.timeZone;
  try {
    secondsIntoDay(now, zone);
  } catch {
    // A zone this browser does not know: the device's own midnight.
    zone = undefined;
  }
  return new Date(
    now.getTime() + (24 * 3600 - secondsIntoDay(now, zone)) * 1000,
  );
}

/** The pause's end if it is still to come. */
export function pausedUntil(closedUntil: string | undefined, now: number) {
  if (!closedUntil) return undefined;
  const until = new Date(closedUntil);
  return until.getTime() > now ? until : undefined;
}

/** "7:30 PM", or "Sat 12:00 AM" when it is more than a day's reach away. */
export function untilWords(
  until: Date,
  now: number,
  timeZone: string | undefined,
) {
  const far = until.getTime() - now >= 20 * 3600_000;
  return formatDate(until.toISOString(), timeZone, {
    ...(far ? { weekday: "short" } : {}),
    hour: "numeric",
    minute: "2-digit",
  });
}

const printerProblems: Record<string, string> = {
  OUT_OF_PAPER: "is out of paper",
  COVER_OPEN: "has its cover open",
  CUTTER_ERROR: "has a cutter fault",
  OVERHEATED: "is too hot and has stopped",
  OTHER_ERROR: "reports a fault",
};

/** Whether the location's settings print a kitchen ticket for every order. */
export const printsEachTicket = (
  settings: Pick<PrinterSettingsDocument, "autoPrint" | "kitchenCopies">,
) => settings.autoPrint !== "OFF" && settings.kitchenCopies > 0;

export type PrinterLine = {
  text: string;
  trouble: boolean;
  /** The printer in trouble. */
  printer?: PrinterResponse;
};

/**
 * One line on the kitchen's printers: the first trouble with its cause, or
 * that they are online. A counter's receipt printer is left out where the
 * location has a kitchen printer.
 */
export function printerLine(
  printers: readonly PrinterResponse[],
  /** Whether a kitchen ticket prints by itself for each order, when that is known. */
  printsEach?: boolean,
): PrinterLine {
  const kitchen = printers.filter((printer) => printer.role === "KITCHEN");
  const watched = kitchen.length > 0 ? kitchen : printers;
  if (watched.length === 0)
    return { text: "no kitchen printer is set up", trouble: false };
  const named = (printer: PrinterResponse) =>
    watched.length > 1 && printer.name
      ? `kitchen printer “${printer.name}”`
      : "kitchen printer";
  const offline = watched.find((printer) => printer.online === false);
  if (offline)
    return {
      text: `${named(offline)} is offline: check its power and network`,
      trouble: true,
      printer: offline,
    };
  const faulty = watched.find((printer) => (printer.problems ?? []).length > 0);
  if (faulty)
    return {
      text: `${named(faulty)} ${(faulty.problems ?? [])
        .map(
          (problem) => printerProblems[problem] ?? printerProblems.OTHER_ERROR,
        )
        .join(" and ")}`,
      trouble: true,
      printer: faulty,
    };
  // The backend sends a ticket to the kitchen's printers that are set up, or
  // to a location's only printer, whatever that one is for.
  const takesTickets = printers.some(
    (printer) =>
      printer.claimed !== false &&
      (printer.role === "KITCHEN" || printers.length === 1),
  );
  return {
    text: `kitchen ${watched.length > 1 ? "printers" : "printer"} online${
      printsEach && takesTickets ? ", a ticket prints for each one" : ""
    }`,
    trouble: false,
  };
}
