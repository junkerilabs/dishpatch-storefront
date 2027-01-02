"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { listAnnouncements } from "@/api/generated/endpoints/public-announcement-controller/public-announcement-controller";
import type { AnnouncementResponse } from "@/api/generated/model";
import { fittingPlan, useOrderPlan } from "@/storefront/ordering/order-plan";

/** The offer the menu shows: the highest priority one that carries a code. */
export function menuOffer(
  announcements: AnnouncementResponse[],
): AnnouncementResponse | undefined {
  return announcements
    .filter(
      (one) =>
        one.id &&
        one.title &&
        one.promoCode &&
        (one.placement === "EVERY_PAGE" || one.placement === "MENU_PAGE"),
    )
    .map((one, index) => ({ one, index }))
    .sort(
      (a, b) =>
        (b.one.priority ?? 0) - (a.one.priority ?? 0) || a.index - b.index,
    )[0]?.one;
}

/** The code in the menu's address, as an offer's link or email puts it there. */
const linkedCode = (params: URLSearchParams) => {
  const code = params.get("coupon")?.trim();
  return code && code.length <= 50 ? code : undefined;
};

/**
 * The restaurant's running offer, above the menu, with a button that puts
 * its code on the order. The offer is one of the owner's announcements; the
 * backend already left out what is not running today. What the code takes
 * off shows in the cart, from the server.
 *
 * A code in the page's address goes on the order by itself, and out of the
 * address, so that going back does not put a code back that was taken off.
 */
export function MenuPromo({
  location,
}: {
  location: { id?: string; acceptsPickup?: boolean; acceptsDelivery?: boolean };
}) {
  const [offer, setOffer] = useState<AnnouncementResponse>();
  const stored = useOrderPlan(location.id);
  const plan = fittingPlan(stored.plan, {
    pickup: location.acceptsPickup !== false,
    delivery: location.acceptsDelivery === true,
  });
  const locationId = location.id;
  useEffect(() => {
    if (!locationId) return;
    let live = true;
    listAnnouncements(locationId).then(
      ({ data }) =>
        live && setOffer(menuOffer(Array.isArray(data) ? data : [])),
      // An offer that cannot be read is not worth an error.
      () => {},
    );
    return () => {
      live = false;
    };
  }, [locationId]);

  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const fromLink = linkedCode(params);
  const [linked, setLinked] = useState<string>();
  const { set } = stored;
  useEffect(() => {
    if (!fromLink || !locationId) return;
    set((now) => ({ ...now, couponCode: fromLink }));
    setLinked(fromLink);
    const rest = new URLSearchParams(params);
    rest.delete("coupon");
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  }, [fromLink, locationId, set, params, pathname, router]);

  const code = offer?.promoCode;
  if (linked && linked === plan.couponCode && linked !== code)
    return (
      <section
        aria-label="Offer"
        className="mt-6 rounded-panel border-2 border-brand border-dashed px-5 py-4"
      >
        <p role="status" className="m-0 font-bold text-[18px]">
          {linked} is on your order
        </p>
        <p className="mt-0.5 mb-0 text-[15px] text-quiet">
          Add your dishes, and it comes off at checkout.
        </p>
      </section>
    );
  if (!offer || !code) return null;
  const applied = plan.couponCode === code;
  return (
    <section
      aria-label="Offer"
      className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-panel border-2 border-brand border-dashed px-5 py-4"
    >
      <div className="min-w-0 flex-[1_1_240px]">
        <p className="m-0 font-bold text-[18px]">{offer.title}</p>
        {offer.body && (
          <p className="mt-0.5 mb-0 text-[15px] text-quiet">{offer.body}</p>
        )}
      </div>
      {applied ? (
        <p role="status" className="m-0 font-bold">
          {code} is on your order
        </p>
      ) : (
        <button
          type="button"
          className="sf-btn sf-btn-p min-h-11 cursor-pointer px-[18px] text-[15px]"
          onClick={() => stored.set({ ...plan, couponCode: code })}
        >
          Apply {code}
        </button>
      )}
    </section>
  );
}
