"use client";

import { Fragment, type ReactNode, useEffect, useState } from "react";

/**
 * Starts its content afresh each time the page is opened again. Next.js can
 * keep a page as it was, hidden, after the person leaves it; a "new" form
 * that already saved something must not come back as that saved thing.
 */
export function FreshOnReturn({ children }: { children: ReactNode }) {
  const [visit, setVisit] = useState(0);
  // The clean-up runs when the page is hidden or left.
  useEffect(() => () => setVisit((count) => count + 1), []);
  return <Fragment key={visit}>{children}</Fragment>;
}
