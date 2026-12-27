"use client";

import { type ReactNode, useState } from "react";
import { Icon } from "../icons";

/**
 * Lets a guest stop the moving strip. For guests who prefer less motion the
 * stylesheet never starts it, and the button is not shown.
 */
export function StripMotion({
  className = "",
  children,
  wide = false,
}: {
  className?: string;
  children: ReactNode;
  /** The strip reaches past both sides of the page, as a tilted one does. */
  wide?: boolean;
}) {
  const [paused, setPaused] = useState(false);
  return (
    <div className={`relative ${className}`} data-paused={paused || undefined}>
      {children}
      <button
        type="button"
        aria-pressed={paused}
        onClick={() => setPaused((now) => !now)}
        // On a strip wider than the page the button stays on the page.
        className={`absolute inset-y-0 ${wide ? "right-5" : "right-0"} flex w-14 cursor-pointer items-center justify-center border-0 bg-second text-on-second motion-reduce:hidden`}
      >
        <Icon name={paused ? "play" : "pause"} size={18} />
        <span className="sr-only">Pause the moving text</span>
      </button>
    </div>
  );
}
