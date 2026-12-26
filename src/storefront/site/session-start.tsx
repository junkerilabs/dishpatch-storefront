"use client";

import { useEffect, useRef } from "react";
import { restoreSession, useSession } from "@/api/session";
import { forgetPlaces } from "@/storefront/ordering/delivery-place";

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
  const wasSignedIn = useRef(false);
  useEffect(() => {
    // What was kept for a customer's order does not outlive their session,
    // however it ended: here, in another tab, or by running out.
    if (status === "signedIn") wasSignedIn.current = true;
    else if (status === "signedOut" && wasSignedIn.current) {
      wasSignedIn.current = false;
      forgetPlaces();
    }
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
