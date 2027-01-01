"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiProblem } from "@/api/http";
import { daysBetween } from "@/storefront/reserve/reserve-rules";

/** How many days are asked for at once while a month fills in. */
const lanes = 4;
/**
 * What a picker asks for ahead of the guest, where the backend counts: it
 * answers 60 calls for table times at once from one address, and one more
 * each second. This stays under that, so the day a guest taps has room.
 */
const mostAtOnce = 45;
const moreASecond = 0.8;
/** How long a guest stays on a party size before the month is asked for. */
const settled = 400;
/** How far the picker looks for the first day with a time on its own. */
const mostDaysToSkip = 14;
/** A day offered further ahead than this is no use on a calendar. */
const mostDays = 366;

let room = mostAtOnce;
let countedAt = 0;
/** Takes room for one call, or says how many milliseconds until there is some. */
function takeRoom(now: number) {
  room = Math.min(mostAtOnce, room + ((now - countedAt) / 1000) * moreASecond);
  countedAt = now;
  if (room < 1) return Math.ceil(((1 - room) / moreASecond) * 1000);
  room -= 1;
  return 0;
}
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const tooMany = (error: unknown) =>
  error instanceof ApiProblem && error.status === 429
    ? (error.retryAfter ?? 1)
    : undefined;

export type DayTimes =
  { state: "asking" | "failed" } | { state: "read"; times: string[] };
type Answer = { party: number; times: string[] };

export type OpenDays = {
  /** Every day that may have times, as "2026-03-14", in order. */
  days: string[];
  /** The day whose times are shown: the one tapped, or the first with any. */
  day: string;
  pickDay: (day: string) => void;
  /** Nobody has chosen `day`: it is the first one with times. */
  onItsOwn: boolean;
  /** Whether a day has times, asking the backend if that is not known yet. */
  hasTimes: (day: string) => Promise<boolean>;
  /** The month on the calendar, as "2026-03". */
  month: string;
  showMonth: (month: string) => void;
  /** What the backend offers on `day`. */
  times: DayTimes;
  /** The backend said this day has no times. */
  isClosed: (day: string) => boolean;
  /** Asks for the shown day once more. */
  askAgain: () => void;
};

/**
 * The days and times a guest can pick from. Every time comes from the backend,
 * which answers for one day at a time: the shown day is asked for first, then
 * the rest of its month, so that days without a time can be greyed out. A day
 * it has not answered for yet can be tapped like any other.
 */
export function useOpenDays({
  first,
  last,
  start,
  party = 1,
  on = true,
  limited = false,
  read,
}: {
  first: string;
  last: string;
  /** The day to open on, such as the one of a time already chosen. */
  start?: string;
  /**
   * How many guests. A day with no room for 2 has none for 4 either, and one
   * with room for 4 has it for 2, so neither is asked for again.
   */
  party?: number;
  on?: boolean;
  /** The backend counts these calls strictly: see `mostAtOnce`. */
  limited?: boolean;
  /** Asks the backend for the times on one day. */
  read: (day: string, party: number) => Promise<string[]>;
}): OpenDays {
  const days = useMemo(() => daysBetween(first, last, mostDays), [first, last]);
  const [answers, setAnswers] = useState<Record<string, Answer[]>>({});
  const [picked, setPicked] = useState(start);
  const [shown, setShown] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);

  /** The times known for a day, or nothing while it is not. */
  const known = (day: string): string[] | undefined => {
    const all = answers[day] ?? [];
    return (
      all.find((one) => one.party === party)?.times ??
      all.find((one) => one.party < party && one.times.length === 0)?.times
    );
  };
  const isClosed = (day: string) => known(day)?.length === 0;
  /** Whether it is settled that the day has times, or that it has none. */
  const isSettled = (day: string) =>
    known(day) !== undefined ||
    (answers[day] ?? []).some(
      (one) => one.party > party && one.times.length > 0,
    );

  const chosen = picked && days.includes(picked) ? picked : undefined;
  const day =
    chosen ??
    days.slice(0, mostDaysToSkip).find((one) => !isClosed(one)) ??
    days[0] ??
    first;
  const month = shown ?? day.slice(0, 7);
  const times = known(day);

  const now = useRef({ read, isSettled });
  now.current = { read, isSettled };
  /** Every call made, so that no day is asked for twice for one party. */
  const calls = useRef(new Map<string, Promise<string[]>>());
  const ask = useCallback((one: string, size: number) => {
    const key = `${one} ${size}`;
    const already = calls.current.get(key);
    if (already) return already;
    const call = now.current.read(one, size).then(
      (found) => {
        setAnswers((all) => ({
          ...all,
          [one]: [
            ...(all[one] ?? []).filter((before) => before.party !== size),
            { party: size, times: found },
          ],
        }));
        return found;
      },
      (error) => {
        calls.current.delete(key);
        throw error;
      },
    );
    calls.current.set(key, call);
    return call;
  }, []);

  const missing = on && days.length > 0 && times === undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `turn` asks for the same day once more
  useEffect(() => {
    if (!missing) return;
    let live = true;
    setFailed(false);
    // The guest never waits for room, but what they ask for takes some.
    if (limited) takeRoom(Date.now());
    ask(day, party)
      .catch(async (error) => {
        // The backend makes room again within a second or two.
        const wait = tooMany(error);
        if (wait === undefined || wait > 5) throw error;
        await sleep(wait * 1000);
        if (live) await ask(day, party);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [missing, day, party, turn, limited, ask]);

  // The rest of the month on the calendar, a few days at a time.
  const partyBefore = useRef(party);
  useEffect(() => {
    if (!on) return;
    let live = true;
    // Going through the sizes one by one must not use the calls up.
    const pause = limited && partyBefore.current !== party ? settled : 0;
    partyBefore.current = party;
    const waiting = days.filter((one) => one.startsWith(month));
    async function lane() {
      if (pause) await sleep(pause);
      for (let one = waiting.shift(); live && one; one = waiting.shift()) {
        if (now.current.isSettled(one)) continue;
        while (limited) {
          const wait = takeRoom(Date.now());
          if (wait === 0) break;
          await sleep(wait);
          if (!live) return;
        }
        // The guest may have tapped it while it waited.
        if (now.current.isSettled(one)) continue;
        try {
          await ask(one, party);
        } catch (error) {
          // A day that cannot be read stays open to a tap, which says why.
          const wait = tooMany(error);
          if (wait === undefined) continue;
          waiting.unshift(one);
          await sleep(Math.max(1, wait) * 1000);
        }
      }
    }
    for (let count = 0; count < lanes; count++) void lane();
    return () => {
      live = false;
    };
  }, [on, limited, days, month, party, ask]);

  return {
    days,
    day,
    // The calendar turns to the month of the day.
    pickDay: (next) => {
      setPicked(next);
      setShown(undefined);
    },
    onItsOwn: chosen === undefined,
    hasTimes: async (one) => {
      if (isSettled(one)) return !isClosed(one);
      if (limited) takeRoom(Date.now());
      return (await ask(one, party)).length > 0;
    },
    month,
    showMonth: setShown,
    times: times
      ? { state: "read", times }
      : { state: failed ? "failed" : "asking" },
    isClosed,
    askAgain: () => {
      setPicked(day);
      for (const key of calls.current.keys())
        if (key.startsWith(day)) calls.current.delete(key);
      setAnswers(({ [day]: _, ...rest }) => rest);
      setTurn((count) => count + 1);
    },
  };
}
