"use client";

import { cn } from "cn";
import { type ReactNode, useId } from "react";
import {
  type Mark,
  type MarkColor,
  type MarkIcon,
  markColors,
  markIcons,
} from "./marks";

/** One choice of several, as a row of boxes to press. */
function Choices<Value extends string>({
  legend,
  none,
  value,
  options,
  onChange,
}: {
  legend: string;
  /** What choosing nothing means. */
  none: string;
  value: Value | null;
  options: { value: Value; label: string; picture: ReactNode }[];
  onChange: (value: Value | null) => void;
}) {
  const name = useId();
  const all = [{ value: null, label: none, picture: null }, ...options];
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-1.5 p-0 text-[13px] font-bold">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {all.map((option) => (
          <label
            key={option.value ?? ""}
            className={cn(
              "border-line has-checked:border-ink has-checked:bg-soft has-focus-visible:outline-ink inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-sm has-checked:font-bold has-checked:shadow-[inset_0_0_0_1px_currentColor] has-focus-visible:outline-2 has-focus-visible:outline-offset-2",
              "has-disabled:cursor-not-allowed has-disabled:opacity-60",
            )}
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            {option.picture}
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A category that says nothing takes as long as most. */
const paceOf = (slow: boolean | null, follows: boolean) =>
  slow ? "slow" : slow === false && follows ? "usual" : null;

const swatch = (color: MarkColor) => (
  <span
    aria-hidden="true"
    className="size-4 flex-none rounded-full"
    style={{ backgroundColor: markColors[color].hex }}
  />
);

export const colorOptions = (Object.keys(markColors) as MarkColor[]).map(
  (value) => ({
    value,
    label: markColors[value].label,
    picture: swatch(value),
  }),
);

const paces = { slow: "Longer", usual: "Standard" } as const;

/**
 * The icon and the color of a category or a dish on kitchen tickets, and
 * whether cooks should start it first.
 */
export function MarkFields({
  mark,
  none,
  follows = false,
  onChange,
}: {
  mark: Mark;
  /** Whether it follows a category in what it doesn't say itself. */
  follows?: boolean;
  /** What choosing nothing means: "None", or the category's own. */
  none: string;
  onChange: (change: Partial<Mark>) => void;
}) {
  return (
    <div className="grid gap-3">
      <Choices
        legend="Icon"
        none={none}
        value={mark.kitchenIcon}
        options={(Object.keys(markIcons) as MarkIcon[]).map((value) => {
          const { label, Icon } = markIcons[value];
          return {
            value,
            label,
            picture: <Icon aria-hidden="true" className="size-[18px]" />,
          };
        })}
        onChange={(kitchenIcon) => onChange({ kitchenIcon })}
      />
      <Choices
        legend="Color"
        none={none}
        value={mark.kitchenColor}
        options={colorOptions}
        onChange={(kitchenColor) => onChange({ kitchenColor })}
      />
      <Choices
        legend="Prep time"
        none={follows ? none : paces.usual}
        value={paceOf(mark.kitchenSlow, follows)}
        options={(follows
          ? (["slow", "usual"] as const)
          : (["slow"] as const)
        ).map((value) => ({ value, label: paces[value], picture: null }))}
        onChange={(pace) =>
          onChange({ kitchenSlow: pace ? pace === "slow" : null })
        }
      />
    </div>
  );
}

// What the kitchen app draws for a dish that takes longer, in
// apps/kitchen/src/board of dishpatch-apps: classic/ticket.tsx, classic/flame.tsx
// and colors.ts.
const slowEdge = "#E0701B";
const slowBand = "#FDEEDD";

const SlowFlame = () => (
  <svg
    viewBox="0 0 24 30"
    role="img"
    aria-label="Takes longer"
    className="h-[30px] w-6 flex-none"
  >
    <path
      fill={slowEdge}
      d="M13 1c.6 4.2-1.6 6.6-3.8 9C7 12.4 4.5 15 4.5 19.2 4.5 24.7 8 29 12.3 29s7.7-3.9 7.7-8.8c0-3.2-1.3-5.6-3.1-7.6.2 2.4-.6 4.2-2.2 5.2.8-5.3-.5-11-1.7-16.8Z"
    />
    <path
      fill="#FFC531"
      d="M12.4 13.5c.2 2.3-.9 3.5-2 4.8-1 1.1-1.9 2.3-1.9 4.3 0 2.6 1.7 4.7 3.8 4.7s3.8-2 3.8-4.5c0-1.6-.6-2.8-1.4-3.8 0 1.2-.4 2-1.1 2.6.3-2.8-.4-5.4-1.2-8.1Z"
    />
  </svg>
);

/**
 * How one dish of it will look on a ticket. One that takes longer has the
 * orange edge in place of its own color, and a flame.
 */
export function TicketLine({
  name,
  comment,
  mark,
}: {
  name: string;
  comment: string;
  mark: Mark;
}) {
  const slow = mark.kitchenSlow === true;
  const hex = mark.kitchenColor ? markColors[mark.kitchenColor].hex : undefined;
  const edge = slow ? slowEdge : hex;
  // The kitchen never draws two flames beside each other.
  const Icon =
    mark.kitchenIcon && !(slow && mark.kitchenIcon === "FLAME")
      ? markIcons[mark.kitchenIcon].Icon
      : undefined;
  return (
    <section
      aria-label="Ticket preview"
      style={{ backgroundColor: slow ? slowBand : "#FFFFFF" }}
      className="relative flex items-center gap-3 overflow-hidden rounded-md border border-[#E3DCCD] px-4 py-2.5 text-[#14110F]"
    >
      {edge ? (
        <span
          data-testid="edge"
          className="absolute inset-y-0 left-0 w-[7px]"
          style={{ backgroundColor: edge }}
        />
      ) : null}
      <span className="font-mono text-lg font-bold">1×</span>
      <span className="min-w-0 flex-1 leading-tight">
        <b className="block text-lg">{name}</b>
        <span
          className="text-sm font-semibold"
          style={{ color: hex ?? "#3D372F" }}
        >
          {comment}
        </span>
      </span>
      {Icon ? (
        <Icon
          className="size-7 flex-none"
          strokeWidth={2.25}
          style={{ color: hex, fill: hex ? `${hex}2E` : "#14110F2E" }}
        />
      ) : null}
      {slow ? <SlowFlame /> : null}
    </section>
  );
}
