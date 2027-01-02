"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { Button, IconButton } from "@/components/admin/button";
import { Field, Input } from "@/components/admin/field";
import { FilterSelect } from "@/components/admin/filters";
import {
  type Dates,
  datesOf,
  datesProblem,
  type Period,
  periodNames,
  periodOf,
  shifted,
  type WeekStart,
} from "./period-rules";

/** Chooses the days of the time sheet: a named period, or a first and a last day. */
export function PeriodPicker({
  dates,
  today,
  weekStartsOn,
  onChange,
}: {
  /** The days shown, once they are known. */
  dates: Dates | undefined;
  today: string;
  weekStartsOn: WeekStart | undefined;
  onChange: (dates: Dates) => void;
}) {
  const [typing, setTyping] = useState(false);
  const shown = dates && periodOf(dates, today, weekStartsOn);
  const period: Period = typing ? "custom" : (shown ?? "week");

  return (
    <>
      <div className="flex items-center gap-1">
        <IconButton
          label="Earlier dates"
          disabled={!dates}
          onClick={() => dates && onChange(shifted(dates, -1))}
        >
          <ChevronLeftIcon aria-hidden="true" />
        </IconButton>
        <FilterSelect
          aria-label="Dates"
          value={period}
          onChange={(event) => {
            const next = event.target.value as Period;
            setTyping(next === "custom");
            if (next !== "custom") onChange(datesOf(next, today, weekStartsOn));
          }}
        >
          {Object.entries(periodNames).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </FilterSelect>
        <IconButton
          label="Later dates"
          disabled={!dates || dates.to >= today}
          onClick={() => dates && onChange(shifted(dates, 1))}
        >
          <ChevronRightIcon aria-hidden="true" />
        </IconButton>
      </div>
      {period === "custom" ? (
        <CustomDates
          // Other days are on the page now, so the fields show those.
          key={`${dates?.from}-${dates?.to}`}
          dates={dates}
          today={today}
          onShow={(next) => {
            setTyping(false);
            onChange(next);
          }}
        />
      ) : null}
    </>
  );
}

function CustomDates({
  dates,
  today,
  onShow,
}: {
  dates: Dates | undefined;
  today: string;
  onShow: (dates: Dates) => void;
}) {
  const [from, setFrom] = useState(dates?.from ?? "");
  const [to, setTo] = useState(dates?.to ?? "");
  const [problem, setProblem] = useState<string>();
  return (
    <form
      aria-label="Custom dates"
      noValidate
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const found = datesProblem(from, to, today);
        setProblem(found);
        if (!found) onShow({ from, to });
      }}
    >
      <Field label="Start date">
        {(field) => (
          <Input
            {...field}
            type="date"
            className="w-auto"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        )}
      </Field>
      <Field label="End date">
        {(field) => (
          <Input
            {...field}
            type="date"
            className="w-auto"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        )}
      </Field>
      <Button type="submit">Show</Button>
      {problem ? (
        <p role="alert" className="text-badtx w-full text-sm font-semibold">
          {problem}
        </p>
      ) : null}
    </form>
  );
}
