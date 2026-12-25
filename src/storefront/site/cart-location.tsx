"use client";

import { createContext, type ReactNode, useContext } from "react";

const CartLocation = createContext<string | undefined>(undefined);

/** Tells the header's cart badge which location this visit orders from. */
export function CartLocationProvider({
  locationId,
  children,
}: {
  locationId: string | undefined;
  children: ReactNode;
}) {
  return <CartLocation value={locationId}>{children}</CartLocation>;
}

export const useCartLocation = () => useContext(CartLocation);
