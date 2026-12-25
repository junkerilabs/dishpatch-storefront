"use client";

import { cn } from "cn";

/**
 * Two to four views of the same thing, side by side, from dp-core.mjs ".seg".
 * One is always chosen.
 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  /** What is being chosen, for screen readers: "Period". */
  label: string;
  options: readonly { value: T; label: string; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be laid out inline here, and the buttons are not form fields
    <div
      role="group"
      aria-label={label}
      className={cn("bg-soft inline-flex rounded-md p-[3px]", className)}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
          className="text-ink2 aria-pressed:bg-card aria-pressed:text-ink min-h-[38px] cursor-pointer rounded border-0 bg-transparent px-3.5 text-sm font-bold whitespace-nowrap hover:text-ink disabled:cursor-not-allowed disabled:opacity-60 aria-pressed:shadow-[0_1px_3px_#0000002E]"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
