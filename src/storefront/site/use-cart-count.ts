"use client";

import { useCart } from "@/storefront/ordering/cart-store";
import { useCartLocation } from "./cart-location";

/** How many items are in the guest's cart, for the header's badge. */
export function useCartCount() {
  return useCart(useCartLocation()).count;
}
