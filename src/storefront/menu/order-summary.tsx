"use client";

import Link from "next/link";
import type { Location } from "@/api/generated/model";
import { CartView } from "@/storefront/ordering/cart-view";
import type { Dish } from "@/storefront/site/dishes";
import { pages } from "@/storefront/site/pages";
import { useCartCount } from "@/storefront/site/use-cart-count";

type Props = {
  dishes: Dish[];
  locationId: string | undefined;
  currency: string | undefined;
  /** The location in full, for the order's plan and its full price. */
  location: Location | undefined;
};

/**
 * "Your order", beside the menu where there is room for both. On a tablet held
 * upright the column left the menu one narrow row of dishes, so it shows from
 * the same width as the header's row of links.
 */
export function OrderSummary(cart: Props) {
  return (
    <aside
      aria-label="Your order"
      className="sticky top-4 max-h-[calc(100dvh-2rem)] flex-[0_0_340px] overflow-y-auto rounded-panel border border-line bg-card p-[22px] tight:hidden"
    >
      <h2 className="sf-h m-0 text-[26px]">Your order</h2>
      <div className="h-4" />
      <CartView {...cart} compact />
    </aside>
  );
}

/**
 * Where the column is not shown, a bar at the foot of the menu opens the
 * order. A layout with no column at all shows the bar at every width.
 */
export function ViewOrderBar({ always = false }: { always?: boolean }) {
  const count = useCartCount();
  if (count === 0 || !pages.cart) return null;
  return (
    <div
      data-order-bar
      className={`${always ? "roomy:px-[clamp(20px,4.4cqi,56px)]" : "roomy:hidden"} sticky bottom-0 z-10 border-line border-t bg-page px-3.5 py-2.5`}
    >
      <div className="roomy:flex roomy:justify-end">
        <Link
          className="sf-btn sf-btn-p roomy:w-fit roomy:min-w-[320px] w-full justify-center"
          href={pages.cart}
        >
          View order · {count} {count === 1 ? "item" : "items"}
        </Link>
      </div>
    </div>
  );
}
