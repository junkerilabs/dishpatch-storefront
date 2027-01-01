"use client";

import { addYears, format, isValid, parse, parseISO } from "date-fns";
import { enUS } from "date-fns/locale/en-US";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { OpenDays } from "@/lib/open-days";
import { dayInFull } from "@/storefront/reserve/reserve-rules";

const withYear = [
  "M/d/yy",
  "M/d/yyyy",
  "MMddyyyy",
  "yyyy/M/d",
  "MMM d yyyy",
  "MMMM d yyyy",
];
const withoutYear = ["M/d", "MMM d", "MMMM d"];

/**
 * The day someone typed, as "2026-03-14", or nothing when it is not a date.
 * Without a year it is the next such day from today on.
 */
export function readDay(typed: string, today: string): string | undefined {
  const text = typed
    .trim()
    .replace(/,/g, " ")
    .replace(/\s+/g, " ")
    .replace(/(?<=\d)[-.](?=\d)/g, "/");
  const from = parseISO(today);
  const read = (formats: string[]) =>
    formats
      .map((one) => parse(text, one, from, { locale: enUS }))
      .find((date) => isValid(date));
  const full = read(withYear);
  if (full) return format(full, "yyyy-MM-dd");
  const short = read(withoutYear);
  if (!short) return undefined;
  return format(short < from ? addYears(short, 1) : short, "yyyy-MM-dd");
}

/** "01/08/2027", as the restaurants here write it. */
const written = (day: string) => format(parseISO(day), "P", { locale: enUS });

/**
 * The day as a field to type in, in step with the calendar under it. It takes
 * text and not the browser's own date field, which cannot be typed in on a
 * phone. A day that cannot be booked is not taken, and the words below say why.
 */
export function TypeDay({
  open,
  today,
  noTimes,
}: {
  open: OpenDays;
  today: string;
  /** What to say when "Friday, March 20" has no times. */
  noTimes: (day: string) => ReactNode;
}) {
  const id = useId();
  const { days, day } = open;
  // What is being typed, until it is taken. It goes with the day it was typed
  // over, so a tap on the calendar clears it.
  const [draft, setDraft] = useState<{
    text: string;
    over: string;
    refused?: ReactNode;
  }>();
  const typed = draft?.over === day ? draft : undefined;
  const latest = useRef(0);
  const shownDay = useRef(day);
  useEffect(() => {
    shownDay.current = day;
  }, [day]);

  async function take(text: string, leaving: boolean) {
    const turn = ++latest.current;
    const refuse = (refused: ReactNode) =>
      setDraft({ text, over: day, refused });
    if (text.trim() === "") return leaving ? setDraft(undefined) : undefined;
    const next = readDay(text, today);
    if (!next)
      return refuse(
        `Type the date as month/day/year, like ${written(days[0] ?? today)}.`,
      );
    const first = days[0] ?? today;
    const last = days.at(-1) ?? today;
    if (next < today) return refuse("That day has passed. Try a later one.");
    if (next < first) return refuse(`The first day is ${dayInFull(first)}.`);
    if (next > last)
      return refuse(
        `That is too far ahead. The last day is ${dayInFull(last)}.`,
      );
    // A day that cannot be read is shown, with its own "Try again".
    const has = await open.hasTimes(next).catch(() => true);
    // Typed on, or another day tapped, while the backend answered.
    if (turn !== latest.current || shownDay.current !== day) return;
    if (!has) return refuse(noTimes(dayInFull(next)));
    if (next !== day) open.pickDay(next);
    // The words being typed stay as they are until the field is left.
    setDraft(leaving ? undefined : { text, over: next });
  }

  const skipped =
    open.onItsOwn &&
    day !== today &&
    open.times.state === "read" &&
    !open.isClosed(day);
  return (
    <>
      <input
        type="text"
        aria-label="Date, as month/day/year"
        aria-describedby={`${id}-said`}
        aria-invalid={typed?.refused ? true : undefined}
        placeholder="MM/DD/YYYY"
        autoComplete="off"
        enterKeyHint="done"
        value={typed?.text ?? written(day)}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          const text = event.target.value;
          latest.current++;
          setDraft({ text, over: day });
          // A whole date moves the calendar at once.
          if (/\d{4}$/.test(text) && readDay(text, today))
            void take(text, false);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          // The form around it is not finished yet.
          event.preventDefault();
          if (typed) void take(typed.text, true);
        }}
        onBlur={(event) => {
          if (!typed) return;
          // Going to the calendar is choosing there instead.
          const to = event.relatedTarget;
          if (to && event.target.closest("fieldset")?.contains(to)) {
            latest.current++;
            return setDraft(undefined);
          }
          void take(typed.text, true);
        }}
        className="min-h-[46px] w-full max-w-[22rem] rounded-(--radius) border border-border bg-transparent px-3.5 font-semibold text-[16px] text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-foreground focus-visible:outline-offset-2 aria-invalid:border-foreground"
      />
      {/* It keeps its line when empty, so that nothing under it moves away
          from a finger on its way to a day. */}
      <p
        id={`${id}-said`}
        role="status"
        className="mt-1.5 mb-1 min-h-[1.25rem] max-w-[22rem] text-[14px] text-foreground leading-5"
      >
        {typed?.refused ??
          (skipped
            ? `Today has no open times, so this starts on ${dayInFull(day)}.`
            : null)}
      </p>
    </>
  );
}
