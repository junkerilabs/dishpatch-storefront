"use client";

import type { ReactElement, ReactNode } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/**
 * A short note that shows on hover and on keyboard focus. It adds to what
 * the control already says: nothing a person needs may live only here.
 */
export function Tip({
  text,
  children,
}: {
  text: ReactNode;
  /** The control the note is about. It must be able to take focus. */
  children: ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent className="text-[13px] font-semibold">
        {text}
      </TooltipContent>
    </Tooltip>
  );
}
