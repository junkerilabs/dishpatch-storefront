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

const paces = { slow: "Takes longer", usual: "Like most dishes" } as const;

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
      <div>
        <Choices
          legend="Time to make"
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
        <p className="text-mut mt-1.5 text-[13px]">
          A dish that takes longer has a flame and an orange edge on its ticket,
          so cooks start it first.
        </p>
      </div>
    </div>
  );
}

/** How one dish of it will look on a ticket. */
export function TicketLine({
  name,
  comment,
  mark,
}: {
  name: string;
  comment: string;
  mark: Mark;
}) {
  const hex = mark.kitchenColor ? markColors[mark.kitchenColor].hex : undefined;
  const Icon = mark.kitchenIcon ? markIcons[mark.kitchenIcon].Icon : undefined;
  return (
    <div
      role="img"
      aria-label="How it looks on a ticket"
      className="relative flex items-center gap-3 overflow-hidden rounded-md border border-[#E3DCCD] bg-white px-4 py-2.5 text-[#14110F]"
    >
      {hex ? (
        <span
          className="absolute inset-y-0 left-0 w-[7px]"
          style={{ backgroundColor: hex }}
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
    </div>
  );
}
