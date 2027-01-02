import { ArrowDown, ArrowUp } from "lucide-react";
import type { Change } from "./reports-rules";

/** How a total moved against the period before: an arrow, by how much, and against what. */
export function Moved({
  change,
  against,
  lessIsBetter = false,
}: {
  change?: Change;
  against?: string;
  /** Going down is good news, as for the minutes until an order is ready. */
  lessIsBetter?: boolean;
}) {
  if (!change || !against) return null;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-0.5 font-bold ${
          change.direction === "same"
            ? ""
            : (change.direction === "down") === lessIsBetter
              ? "text-oktx"
              : "text-badtx"
        }`}
      >
        {change.direction === "up" ? (
          <ArrowUp aria-hidden className="size-3.5" />
        ) : change.direction === "down" ? (
          <ArrowDown aria-hidden className="size-3.5" />
        ) : null}
        {change.direction === "same" ? "No change" : change.text}
        {change.direction === "same" ? null : (
          <span className="sr-only"> {change.direction}</span>
        )}
      </span>
      <span className="text-mut">{against}</span>
    </span>
  );
}
