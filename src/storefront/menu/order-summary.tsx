"use client";

import { useCartCount } from "@/storefront/site/use-cart-count";

/**
 * "Your order", beside the menu on a desktop. The cart stories (DS-35 and
 * DS-36) fill it with the guest's dishes and the server's prices, and add the
 * "View order" bar on a phone. Until then the order is always empty.
 */
export function OrderSummary({ from }: { from: string | undefined }) {
  const count = useCartCount();
  return (
    <aside
      aria-label="Your order"
      className="sticky top-4 flex-[0_0_340px] rounded-panel border border-line bg-card p-[22px] phone:hidden"
    >
      <h2 className="sf-h m-0 text-[26px]">Your order</h2>
      {from && (
        <p className="mt-1.5 mb-0 text-[15px] text-quiet">Pickup from {from}</p>
      )}
      {count === 0 && (
        <p className="mt-4 mb-0 border-line border-t pt-4 text-quiet">
          Your order is empty. Add a dish from the menu to start.
        </p>
      )}
    </aside>
  );
}
