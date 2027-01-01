import { cn } from "cn";
import type { ReactNode } from "react";

export type Stat = {
  /** "Orders today" */
  label: string;
  /** Already formatted by the caller: "42", "$1,204.50". */
  value: ReactNode;
  /** A line below: "6 more than last Tuesday". */
  note?: ReactNode;
};

/**
 * A row of headline numbers in one card, from dp-core.mjs ".tiles". It wraps
 * to as many rows as the width needs, with hairlines between the tiles.
 */
export function StatBand({
  stats,
  label,
  pairs = false,
  className,
}: {
  stats: readonly Stat[];
  /** What the numbers are about, for screen readers: "Today". */
  label: string;
  /** Two in a row on a phone and four on a computer, for short numbers. */
  pairs?: boolean;
  className?: string;
}) {
  return (
    <dl
      aria-label={label}
      className={cn(
        "bg-card border-line m-0 grid overflow-hidden rounded-lg border",
        pairs
          ? "grid-cols-2 lg:grid-cols-4"
          : "grid-cols-[repeat(auto-fit,minmax(min(210px,100%),1fr))]",
        className,
      )}
    >
      {stats.map((stat) => (
        <div
          key={stat.label}
          className={cn(
            "border-line -mt-px -ml-px min-w-0 border-t border-l px-5 py-4",
            pairs && "max-md:px-4",
          )}
        >
          <dt className="text-mut text-xs font-bold tracking-[0.1em] uppercase">
            {stat.label}
          </dt>
          <dd
            className={cn(
              "font-heading m-0 mt-1 text-[28px] leading-[1.08] font-extrabold tracking-[-0.025em] tabular-nums",
              pairs && "[overflow-wrap:anywhere] max-md:text-2xl",
            )}
          >
            {stat.value}
          </dd>
          {stat.note ? (
            <dd className="text-ink2 m-0 mt-1 text-[13px]">{stat.note}</dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}
