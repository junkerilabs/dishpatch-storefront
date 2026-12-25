"use client";

import { cn } from "cn";
import { type ReactNode, useId } from "react";

/**
 * Pick one of a few options, each a 44 px box, from dp-core.mjs ".pick".
 * Real radio buttons, so arrow keys and forms work as people expect.
 */
export function Pick<T extends string>({
  label,
  options,
  value,
  onChange,
  error,
  className,
}: {
  label: string;
  options: readonly { value: T; label: ReactNode; disabled?: boolean }[];
  value: T | undefined;
  onChange: (value: T) => void;
  error?: string;
  className?: string;
}) {
  const name = useId();
  const errorId = `${name}-error`;
  return (
    <fieldset
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? errorId : undefined}
      className={cn("m-0 grid min-w-0 gap-1.5 border-0 p-0", className)}
    >
      <legend className="mb-1.5 p-0 text-[13px] font-bold">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <label key={option.value} className="relative block cursor-pointer">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              disabled={option.disabled}
              onChange={() => onChange(option.value)}
              className="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
            />
            <span className="bg-card border-line peer-checked:bg-ink peer-checked:border-ink peer-checked:text-paper peer-hover:bg-soft peer-checked:peer-hover:bg-ink peer-disabled:bg-soft peer-disabled:text-mut flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border px-3 text-[15px] font-bold whitespace-nowrap peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accd peer-disabled:line-through">
              {option.label}
            </span>
          </label>
        ))}
      </div>
      {error ? (
        <p id={errorId} className="text-badtx text-[13px] font-semibold">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
