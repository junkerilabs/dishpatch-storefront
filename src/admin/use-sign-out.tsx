"use client";

import { useState } from "react";
import { signOut } from "@/api/session";
import { Notice } from "@/components/admin/notice";

/** Signing out from a card, where a failure is said on the card itself. */
export function useSignOut() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function leave() {
    setBusy(true);
    setFailed(false);
    try {
      await signOut();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }
  return { busy, failed, leave };
}

export const SignOutFailed = () => (
  <Notice>
    <p className="font-semibold">
      Could not sign out. You are still signed in. Try again.
    </p>
  </Notice>
);
