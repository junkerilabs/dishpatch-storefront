"use client";

import { useEffect } from "react";
import { restoreSession, useSession } from "@/api/session";

/**
 * A note that this browser has signed in to this storefront. It is not a
 * token and opens nothing: it only saves a guest's every page from asking the
 * backend for a session that was never there.
 */
const hint = "dishpatch-signed-in";

/**
 * On every storefront page: a customer who signed in before is still signed
 * in after a reload. A guest who never signed in is not asked about.
 */
export function SessionStart() {
  const { status } = useSession();
  useEffect(() => {
    try {
      if (status === "loading")
        void restoreSession(localStorage.getItem(hint) === "1");
      else if (status === "signedIn") localStorage.setItem(hint, "1");
      else localStorage.removeItem(hint);
    } catch {
      // Storage is switched off: ask the backend on every page instead.
      if (status === "loading") void restoreSession();
    }
  }, [status]);
  return null;
}
