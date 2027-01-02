import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";

/** A white panel with a hairline, from dp-core.mjs ".card". */
export function Card({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn("bg-card border-line rounded-lg border", className)}
      {...props}
    />
  );
}

/** A card's title row, from dp-console.mjs `head`. */
export function CardHead({
  title,
  sub,
  children,
  id,
}: {
  title: string;
  sub?: ReactNode;
  /** Actions on the right. */
  children?: ReactNode;
  id?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-2.5 max-sm:flex-wrap">
      <div className="min-w-0">
        <h2 id={id} className="text-base font-bold">
          {title}
        </h2>
        {sub ? <p className="text-mut text-sm">{sub}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** Identifiers, slugs, domains and codes, from dp-console.mjs `mono`. */
export function Mono({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn("font-mono text-[13px] font-medium", className)}
      {...props}
    />
  );
}
