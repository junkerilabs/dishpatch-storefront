"use client";

import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { format, parseISO } from "date-fns";
import { type ReactNode, useId, useState } from "react";
import { enUS } from "react-day-picker/locale/en-US";
import { Calendar } from "@/components/ui/calendar";
import type { OpenDays } from "@/lib/open-days";
import { dayInFull, timeLabel } from "@/storefront/reserve/reserve-rules";
import { TypeDay } from "./type-day";

/** More times than this are split into parts of the day. */
const mostTogether = 12;
const parts = [
  { from: 0, name: "After midnight" },
  { from: 5, name: "Morning" },
  { from: 12, name: "Afternoon" },
  { from: 17, name: "Evening" },
];

const focus =
  "focus-visible:outline-2 focus-visible:outline-foreground focus-visible:outline-offset-2";
const chip = `flex min-h-[46px] cursor-pointer flex-col items-center justify-center whitespace-nowrap rounded-(--radius) border border-border bg-transparent px-2 font-semibold text-foreground data-pressed:border-foreground data-pressed:bg-foreground data-pressed:text-background data-disabled:cursor-not-allowed data-disabled:text-muted-foreground data-disabled:line-through data-disabled:opacity-60 ${focus}`;
const legend = "mb-2.5 p-0 font-bold text-[16px]";

/** The hour a time falls in, on the restaurant's clock. */
function hourIn(time: string, timeZone: string | undefined) {
  const read = (zone?: string) =>
    Number(
      new Intl.DateTimeFormat("en-US", {
        hour: "numeric",
        hourCycle: "h23",
        timeZone: zone,
      }).format(new Date(time)),
    );
  try {
    return read(timeZone);
  } catch {
    return read();
  }
}

/** The times of one day by part of the day, in the order they come. */
export function partsOf(times: string[], timeZone: string | undefined) {
  const found = new Map<string, string[]>();
  for (const time of times) {
    const hour = hourIn(time, timeZone);
    const { name } = parts.findLast((one) => one.from <= hour) ?? parts[0];
    found.set(name, [...(found.get(name) ?? []), time]);
  }
  return [...found].map(([name, own]) => ({ name, times: own }));
}

/** The day's times as buttons, a part of the day at a time when there are many. */
function Times({
  times,
  timeZone,
  value,
  onPick,
  isNow,
}: {
  times: string[];
  timeZone: string | undefined;
  value: string | undefined;
  onPick: (time: string) => void;
  isNow?: (time: string) => boolean;
}) {
  const split = times.length > mostTogether ? partsOf(times, timeZone) : [];
  const [asked, setAsked] = useState<string>();
  const part =
    split.find((one) => one.name === asked) ??
    split.find((one) => value && one.times.includes(value)) ??
    split.find((one) => isNow && one.times.some(isNow)) ??
    split[0];
  return (
    <div className="grid gap-3">
      {split.length > 1 && (
        <ToggleGroup
          aria-label="Part of the day"
          value={[part.name]}
          onValueChange={([name]) => name && setAsked(name)}
          className="flex flex-wrap gap-1 rounded-(--radius) bg-muted p-1"
        >
          {split.map(({ name }) => (
            <Toggle
              key={name}
              value={name}
              className={`min-h-[44px] flex-1 cursor-pointer whitespace-nowrap rounded-(--radius) border-0 bg-transparent px-2.5 font-bold text-[14px] text-foreground data-pressed:bg-foreground data-pressed:text-background ${focus}`}
            >
              {name}
            </Toggle>
          ))}
        </ToggleGroup>
      )}
      <ToggleGroup
        aria-label="Time"
        value={value ? [value] : []}
        // Pressing the chosen time again keeps it.
        onValueChange={([time]) => {
          const next = time ?? value;
          if (next) onPick(next);
        }}
        className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2"
      >
        {(part?.times ?? times).map((time) => (
          <Toggle
            key={time}
            value={time}
            disabled={isNow?.(time)}
            className={chip}
          >
            <span>{timeLabel(time, timeZone)}</span>
            {isNow?.(time) && (
              // The space keeps the two apart in the button's spoken name.
              <>
                {" "}
                <span className="font-normal text-[12px]">now</span>
              </>
            )}
          </Toggle>
        ))}
      </ToggleGroup>
    </div>
  );
}

/**
 * A month calendar with the day as a field to type in, and the open times of
 * that day. Days without a
 * time are greyed out and cannot be tapped. The calendar is react-day-picker,
 * which brings its own keyboard and screen reader support. It works in days of
 * the page's own clock, so a day goes in and comes out as the same date in any
 * time zone; the times are on the restaurant's clock.
 */
export function PickDayTime({
  open,
  today,
  timeZone,
  value,
  onPick,
  isNow,
  dayTitle = "Which day?",
  timeTitle = "What time?",
  noTimes = (day) => `No times are open on ${day}. Try another day.`,
}: {
  open: OpenDays;
  today: string;
  timeZone: string | undefined;
  /** The time chosen, as the backend wrote it. */
  value: string | undefined;
  onPick: (time: string) => void;
  /** A time that is listed and cannot be chosen: the one it is now. */
  isNow?: (time: string) => boolean;
  dayTitle?: string;
  timeTitle?: string;
  /** What to say when "Friday, March 20" has no times. */
  noTimes?: (day: string) => ReactNode;
}) {
  const id = useId();
  const { days, day, times } = open;
  const name = dayInFull(day);
  return (
    <div className="@container">
      <div className="grid gap-5 @min-[35rem]:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] @min-[35rem]:gap-7 *:min-w-0">
        <fieldset className="m-0 border-0 p-0">
          <legend className={legend}>{dayTitle}</legend>
          <TypeDay open={open} today={today} noTimes={noTimes} />
          <Calendar
            mode="single"
            required
            locale={enUS}
            labels={{
              // The number on the button is part of its spoken name.
              labelDayButton: (date, { today, selected }) =>
                `${today ? "Today, " : ""}${format(date, "EEEE, MMMM d, yyyy")}${selected ? ", selected" : ""}`,
            }}
            showOutsideDays={false}
            className="w-full max-w-[22rem] bg-transparent p-0 [--cell-radius:var(--radius)] [--cell-size:2.75rem]"
            classNames={{
              root: "w-full",
              month_caption:
                "flex h-(--cell-size) w-full items-center justify-center px-(--cell-size)",
              caption_label: "select-none font-bold text-[16px]",
              weekday:
                "flex-1 select-none font-semibold text-[13px] text-muted-foreground",
              week: "mt-1 flex w-full gap-0.5",
              day_button:
                "min-w-0 cursor-pointer rounded-(--radius) font-semibold text-[15px] disabled:cursor-not-allowed disabled:line-through data-[selected-single=true]:bg-foreground data-[selected-single=true]:text-background data-[selected-single=true]:hover:bg-foreground data-[selected-single=true]:hover:text-background",
              today:
                "rounded-(--radius) bg-muted text-foreground data-[selected=true]:bg-transparent",
            }}
            today={parseISO(today)}
            startMonth={parseISO(days[0] ?? day)}
            endMonth={parseISO(days.at(-1) ?? day)}
            month={parseISO(`${open.month}-01`)}
            onMonthChange={(month) => open.showMonth(format(month, "yyyy-MM"))}
            selected={parseISO(day)}
            onSelect={(date) => open.pickDay(format(date, "yyyy-MM-dd"))}
            disabled={(date) => {
              const one = format(date, "yyyy-MM-dd");
              // The day in hand keeps the keyboard's place when it turns out
              // to have no times; the words beside it say so.
              return !days.includes(one) || (one !== day && open.isClosed(one));
            }}
          />
        </fieldset>
        <fieldset className="m-0 border-0 p-0" aria-describedby={`${id}-day`}>
          <legend className={legend}>{timeTitle}</legend>
          <p id={`${id}-day`} className="mt-0 mb-2.5 text-muted-foreground">
            {name}
          </p>
          <div role="status">
            {times.state === "asking" && (
              <p className="m-0 text-muted-foreground">Loading times…</p>
            )}
            {times.state === "read" &&
              (times.times.length === 0 ? (
                <p className="m-0">{noTimes(name)}</p>
              ) : (
                <span className="sr-only">
                  {times.times.length}{" "}
                  {times.times.length === 1 ? "time" : "times"} open on {name}
                </span>
              ))}
            {times.state === "failed" && (
              <p className="m-0">We could not load the times just now.</p>
            )}
          </div>
          {times.state === "failed" && (
            <button
              type="button"
              className={`min-h-11 cursor-pointer border-0 bg-transparent p-0 font-bold text-foreground underline underline-offset-2 ${focus}`}
              onClick={open.askAgain}
            >
              Try again
            </button>
          )}
          {times.state === "read" && times.times.length > 0 && (
            <Times
              // Another day starts on its own first part.
              key={day}
              times={times.times}
              timeZone={timeZone}
              value={value}
              onPick={onPick}
              isNow={isNow}
            />
          )}
        </fieldset>
      </div>
    </div>
  );
}
