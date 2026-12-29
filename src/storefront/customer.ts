"use client";

import { useSession } from "@/api/session";

/**
 * The signed-in customer, or nobody. Someone who works at the restaurant is
 * signed in on the same site, and the backend takes no order or booking from
 * a staff account: here they are a guest, and their sign-in is not sent.
 */
export function useCustomer() {
  const session = useSession();
  return session.status === "signedIn" &&
    session.profile.roles?.includes("CUSTOMER")
    ? session.profile
    : undefined;
}
