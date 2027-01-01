"use client";

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

/** Pictures only, never merged: the drawn idea with ?idea=1, else the page as it is. */
export function Idea({ idea, now }: { idea: ReactNode; now: ReactNode }) {
  return useSearchParams().get("idea") ? idea : now;
}
