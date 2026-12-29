import type { Location } from "@/api/generated/model";
import { phoneLabel } from "@/storefront/site/location-lines";
import { ordersOff } from "./payment-rules";

/**
 * The one message for a location where no order can be placed online: it takes
 * no payment of any kind, or online orders are switched off. The menu, the
 * dish pop-up, the cart and checkout all show this and nothing else about it.
 * Renders nothing for any other location, a closed or paused one included.
 */
export function NoOrders({
  location,
  className = "",
}: {
  location: Location | undefined;
  className?: string;
}) {
  if (!ordersOff(location)) return null;
  const phone = location?.phone;
  return (
    <p
      role="status"
      data-no-orders=""
      className={`m-0 rounded-panel bg-band px-4 py-3 font-semibold ${className}`}
    >
      This location is not taking online orders right now. You can still read
      the menu
      {phone ? (
        <>
          , or call{" "}
          <a href={`tel:${phone}`} className="whitespace-nowrap">
            {phoneLabel(phone)}
          </a>{" "}
          to order.
        </>
      ) : (
        "."
      )}
    </p>
  );
}
