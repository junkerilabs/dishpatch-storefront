"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiProblem } from "@/api/http";
import { daysBetween } from "@/storefront/reserve/reserve-rules";

/** How many days are asked for at once while a month fills in. */
const lanes = 4;
/**
 * The most days asked for ahead of the guest in a minute, over every picker on
 * the page. The backend answers 60 a minute from one address for table times,
 * so the day a guest taps always has room.
 */
const mostAMinute = 40;
/** How far the picker looks for the first day with a time on its own. */
const mostDaysToSkip = 14;
/** A day offered further ahead than this is no use on a calendar. */
const mostDays = 366;

const asked: number[] = [];
/** Milliseconds until another day may be asked for ahead of the guest. */
function waitForRoom() {
  const now = Date.now();
  while (asked.length > 0 && asked[0] <= now - 60_000) asked.shift();
  return asked.length < mostAMinute ? 0 : asked[0] + 60_000 - now;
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
  read,
}: {
  first: string;
  last: string;
  /** The day to open on, such as the one of a time already chosen. */
  start?: string;
  /** How many guests: a day with no room for 2 has none for 4 either. */
  party?: number;
  on?: boolean;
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

  const day =
    (picked && days.includes(picked) ? picked : undefined) ??
    days.slice(0, mostDaysToSkip).find((one) => !isClosed(one)) ??
    days[0] ??
    first;
  const month = shown ?? day.slice(0, 7);
  const times = known(day);

  const now = useRef({ read, known });
  now.current = { read, known };
  const flying = useRef(new Map<string, Promise<unknown>>());
  const ask = useCallback((one: string, size: number) => {
    const key = `${one} ${size}`;
    const already = flying.current.get(key);
    if (already) return already;
    asked.push(Date.now());
    const answer = now.current
      .read(one, size)
      .then((found) =>
        setAnswers((all) => ({
          ...all,
          [one]: [
            ...(all[one] ?? []).filter((before) => before.party !== size),
            { party: size, times: found },
          ],
        })),
      )
      .finally(() => flying.current.delete(key));
    flying.current.set(key, answer);
    return answer;
  }, []);

  const missing = on && days.length > 0 && times === undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `turn` asks for the same day once more
  useEffect(() => {
    if (!missing) return;
    let live = true;
    setFailed(false);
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
  }, [missing, day, party, turn, ask]);

  // The rest of the month on the calendar, a few days at a time.
  useEffect(() => {
    if (!on) return;
    let live = true;
    const waiting = days.filter((one) => one.startsWith(month));
    async function lane() {
      for (let one = waiting.shift(); live && one; one = waiting.shift()) {
        if (now.current.known(one)) continue;
        for (let wait = waitForRoom(); wait > 0; wait = waitForRoom()) {
          await sleep(wait);
          if (!live) return;
        }
        // A day that cannot be read stays open to a tap, which says why.
        await ask(one, party).catch((error) =>
          sleep((tooMany(error) ?? 0) * 1000),
        );
      }
    }
    for (let count = 0; count < lanes; count++) void lane();
    return () => {
      live = false;
    };
  }, [on, days, month, party, ask]);

  return {
    days,
    day,
    pickDay: setPicked,
    month,
    showMonth: setShown,
    times: times
      ? { state: "read", times }
      : { state: failed ? "failed" : "asking" },
    isClosed,
    askAgain: () => {
      setPicked(day);
      setAnswers(({ [day]: _, ...rest }) => rest);
      setTurn((count) => count + 1);
    },
  };
}
