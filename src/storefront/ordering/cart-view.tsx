"use client";

import { Clock } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { CartLineResponse, Location } from "@/api/generated/model";
import { useSession } from "@/api/session";
import { formatMoney } from "@/lib/money";
import { pointsWords } from "@/storefront/account/rewards-rules";
import type { Dish } from "@/storefront/site/dishes";
import { dishHref, lineHref, pages } from "@/storefront/site/pages";
import { type CartCheck, useCartCheck } from "./cart-check";
import { CartPrice, cartTotal, PlanStrip, useCartPrice } from "./cart-price";
import { cartProblem, goneLines } from "./cart-problems";
import { type CartLine, cartCount, cartKeptForMs, useCart } from "./cart-store";
import { coCard, coLink, coStrip, Fact } from "./checkout-frame";
import { NoOrders } from "./no-orders";
import { OrderDetails } from "./order-details";
import { fittingPlan, useOrderPlan } from "./order-plan";
import { requestedLabel, soonLine } from "./order-times";
import { noWayToPay } from "./payment-rules";

type Props = {
  dishes: Dish[];
  locationId: string | undefined;
  /** For the smallest-order message, such as "USD". */
  currency: string | undefined;
  /** The narrow column beside the menu, without photos. */
  compact?: boolean;
  /**
   * The location in full. With it the cart shows how the order is planned,
   * takes a promo code and shows the full price; without it, the subtotal.
   */
  location?: Location;
  /** The restaurant's name, for the line under the page's heading. */
  restaurant?: string;
  /** The guest can order from another location, so the line names this one. */
  manyLocations?: boolean;
  /** The owner's featured dishes, under the owner's own heading. */
  picks?: { heading: string; dishes: Dish[] };
  /** Google Maps' browser key, where the restaurant's settings hold one. */
  mapsKey?: string;
};

/** No more than one row of the owner's picks sits under the order. */
const mostPicks = 2;
const tapLink =
  "inline-flex min-h-11 items-center font-semibold text-[15px] text-ink underline underline-offset-2";

const stepButton =
  "size-10 cursor-pointer border-0 bg-transparent text-[20px] text-ink disabled:cursor-not-allowed disabled:opacity-40";
const textButton =
  "cursor-pointer border-0 bg-transparent p-0 font-semibold text-[14px] text-ink underline";

/** The names of a line's choices, from the live menu. */
function choiceNames(dish: Dish | undefined, line: CartLine) {
  const names = (dish?.groups ?? []).flatMap((group) =>
    group.choices
      .filter((choice) => line.choiceIds.includes(choice.id))
      .map((choice) => choice.name),
  );
  return [...names, ...(line.note ? [`Note: ${line.note}`] : [])].join(" · ");
}

function Line({
  line,
  dish,
  priced,
  why,
  compact,
  cart,
  on,
}: {
  line: CartLine;
  dish: Dish | undefined;
  priced: CartLineResponse | undefined;
  why: "gone" | "soldOut" | undefined;
  compact: boolean;
  cart: ReturnType<typeof useCart>;
  /** The page whose dish sheet "Edit" opens. */
  on: string;
}) {
  const name = dish?.name ?? "A dish that is no longer on the menu";
  const total = priced?.lineTotal ? formatMoney(priced.lineTotal) : undefined;
  return (
    <li className="flex gap-3.5 border-line border-b py-4">
      {!compact && dish?.imageUrl && (
        <div className="sf-slot size-[72px] flex-none rounded-picture">
          {/* biome-ignore lint/performance/noImgElement: the photo's host is the backend's storage, which this app does not resize */}
          <img
            src={dish.imageUrl}
            alt=""
            className="absolute inset-0 size-full object-cover"
          />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex justify-between gap-3">
          <b>{name}</b>
          {total && !why && <span className="font-bold">{total}</span>}
        </div>
        {choiceNames(dish, line) && (
          <p className="mt-0.5 mb-0 text-[14px] text-quiet">
            {choiceNames(dish, line)}
          </p>
        )}
        {why && (
          <p className="mt-1 mb-0 font-semibold text-[14px] text-destructive">
            {why === "gone"
              ? "No longer on the menu. Remove it to go on."
              : "Sold out. Remove it to go on."}
          </p>
        )}
        <div className="mt-2.5 flex items-center justify-between gap-3">
          {why ? (
            <span />
          ) : (
            // biome-ignore lint/a11y/useSemanticElements: two buttons and a number, not a form field set
            <div
              role="group"
              aria-label={`Quantity of ${name}`}
              className="inline-flex items-center rounded-button border border-line"
            >
              <button
                type="button"
                aria-label="One fewer"
                disabled={line.quantity <= (dish?.minQuantity ?? 1)}
                onClick={() => cart.setQuantity(line.key, line.quantity - 1)}
                className={stepButton}
              >
                −
              </button>
              <span className="min-w-5 text-center font-bold">
                {line.quantity}
              </span>
              <button
                type="button"
                aria-label="One more"
                disabled={line.quantity >= (dish?.maxQuantity ?? 99)}
                onClick={() => cart.setQuantity(line.key, line.quantity + 1)}
                className={stepButton}
              >
                +
              </button>
            </div>
          )}
          <span className="flex gap-4">
            {dish && !why && (
              <Link
                href={lineHref(dish.id, line.key, on)}
                scroll={false}
                // On the cart's page the sheet gives the keyboard back here.
                data-dish={compact ? undefined : dish.id}
                className={`font-semibold text-[14px] ${compact ? "" : "underline"}`}
              >
                Edit <span className="sr-only">{name}</span>
              </Link>
            )}
            <button
              type="button"
              className={textButton}
              onClick={() => cart.remove(line.key)}
            >
              Remove <span className="sr-only">{name}</span>
            </button>
          </span>
        </div>
      </div>
    </li>
  );
}

function Totals({ check }: { check: CartCheck }) {
  const priced =
    check.status === "priced"
      ? check.priced
      : check.status === "asking"
        ? check.last
        : undefined;
  if (!priced?.subtotal) return null;
  return (
    <dl
      className={`m-0 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 ${check.status === "asking" ? "opacity-60" : ""}`}
      aria-busy={check.status === "asking"}
    >
      <dt className="font-bold text-[19px]">Subtotal</dt>
      <dd className="m-0 font-bold text-[19px]">
        {formatMoney(priced.subtotal)}
      </dd>
      <dd className="col-span-2 m-0 text-[14px] text-quiet">
        Tax and fees are added at checkout.
      </dd>
    </dl>
  );
}

/** Where the order is going and when, with a way to change it. */
function PlanCard({
  location,
  restaurant,
  manyLocations,
  mapsKey,
}: {
  location: Location;
  restaurant: string | undefined;
  manyLocations: boolean;
  mapsKey: string | undefined;
}) {
  const stored = useOrderPlan(location.id);
  const plan = fittingPlan(stored.plan, {
    pickup: location.acceptsPickup !== false,
    delivery: location.acceptsDelivery === true,
  });
  const [now] = useState(() => new Date());
  const delivery = plan.fulfillment === "DELIVERY";
  return (
    <section
      aria-label={delivery ? "Delivery details" : "Pickup details"}
      className={coCard}
    >
      <Fact
        icon={<Clock size={20} />}
        title={`${delivery ? "Delivery" : "Pickup"}${location.name ? ` · ${location.name}` : ""}`}
        detail={
          plan.requestedTime
            ? requestedLabel(plan.requestedTime, location.timeZone, now)
            : ["As soon as possible", soonLine(location, plan.fulfillment)]
                .filter(Boolean)
                .join(" · ")
        }
        action={
          pages.cart && (
            // Opens the order details pop-up, which this card holds.
            <Link
              href={`${pages.cart}?order=${delivery ? "delivery" : "pickup"}`}
              scroll={false}
              className={`${coLink} inline-flex min-h-11 items-center`}
            >
              Change{" "}
              <span className="sr-only">pickup or delivery, and the time</span>
            </Link>
          )
        }
      />
      <OrderDetails
        location={location}
        restaurant={restaurant ?? location.name ?? ""}
        manyLocations={manyLocations}
        mapsKey={mapsKey}
        inCart
      />
    </section>
  );
}

/**
 * The owner's featured dishes that are not in the order yet, under the
 * owner's own heading. The page does not know which dishes go together, so
 * it does not say so.
 */
function Picks({ heading, dishes }: { heading: string; dishes: Dish[] }) {
  return (
    <section aria-labelledby="cart-picks" className={coCard}>
      <h2 id="cart-picks" className="m-0 font-bold text-[20px]">
        {heading}
      </h2>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-3 p-0">
        {dishes.map((dish) => (
          <li
            key={dish.id}
            className="flex items-center gap-3 rounded-[calc(var(--sf-r)*0.5)] border border-line p-2.5"
          >
            {dish.imageUrl && (
              <div className="sf-slot size-14 flex-none rounded-picture">
                {/* biome-ignore lint/performance/noImgElement: the photo's host is the backend's storage, which this app does not resize */}
                <img
                  src={dish.imageUrl}
                  alt=""
                  loading="lazy"
                  className="absolute inset-0 size-full object-cover"
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <b className="block text-[15px]">{dish.name}</b>
              {dish.price && (
                <span className="text-[14px] text-quiet">{dish.price}</span>
              )}
            </div>
            <Link
              href={dishHref(dish.id, pages.cart)}
              scroll={false}
              data-dish={dish.id}
              aria-label={`${dish.name}: ${dish.hasChoices ? "choose options" : "add to your order"}`}
              className="sf-plus inline-flex flex-none items-center justify-center no-underline"
            >
              +
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * "Your order": the guest's lines with the live menu's names and the
 * server's prices. Whatever no longer fits is said, with a way to fix it.
 * Beside the menu it is one narrow column. On its own page it is the items
 * and, beside them from a desktop's width, the summary with the price.
 */
export function CartView({
  dishes,
  locationId,
  currency,
  compact = false,
  location,
  restaurant,
  manyLocations = false,
  picks,
  mapsKey,
}: Props) {
  const cart = useCart(locationId);
  const session = useSession();
  const stored = useOrderPlan(locationId);
  const { lines, savedAt } = cart.cart;
  const byId = useMemo(
    () => new Map(dishes.map((dish) => [dish.id, dish])),
    [dishes],
  );
  const gone = goneLines(lines, byId);
  const goneKeys = new Map(gone.map(({ line, why }) => [line.key, why]));
  // Only what can still be ordered is sent to be priced.
  const orderable = useMemo(
    () =>
      lines.filter((line) => {
        const dish = byId.get(line.itemId);
        return dish && !dish.soldOut;
      }),
    [lines, byId],
  );
  const check = useCartCheck(locationId, orderable);
  const price = useCartPrice(location, orderable);
  // A refused code is the code's problem: the order itself still passes.
  const total = cartTotal(price);
  const priced =
    check.status === "priced"
      ? check.priced.lines
      : check.status === "asking"
        ? check.last?.lines
        : undefined;
  // The server answers in the order the lines were sent.
  const pricedByKey = new Map(
    orderable.map((line, index) => [line.key, priced?.[index]]),
  );
  const problem =
    check.status === "refused"
      ? cartProblem(check.problem, lines, byId, (amount) =>
          formatMoney({ amount, currency }),
        )
      : undefined;
  // Read once per render of a saved cart, to say when it is an old one.
  const old = savedAt > 0 && Date.now() - savedAt > cartKeptForMs;

  if (lines.length === 0)
    return (
      <div
        className={`grid justify-items-start gap-3 border-line border-t pt-4 ${compact ? "" : "mt-5"}`}
      >
        <p className="m-0 text-quiet">
          Your order is empty. Add a dish from the menu to start.
        </p>
        {!compact && (
          <Link className="sf-btn sf-btn-o" href={pages.menu}>
            See the menu
          </Link>
        )}
      </div>
    );

  const closed = noWayToPay(location);
  // The dish sheet opens on the page the guest is on.
  const on = compact ? pages.menu : (pages.cart ?? pages.menu);
  const oldNote = old && (
    <p className="m-0 rounded-[calc(var(--sf-r)*0.5)] bg-band px-3.5 py-2.5 text-[15px]">
      You started this order a while ago. The menu and prices below are today's.
    </p>
  );
  const goneNote = gone.length > 0 && (
    <div
      role="alert"
      className="grid justify-items-start gap-2 rounded-[calc(var(--sf-r)*0.5)] border border-destructive px-3.5 py-3 text-[15px]"
    >
      <p className="m-0 font-semibold">
        {gone.length === 1
          ? "One dish in your order is no longer available."
          : `${gone.length} dishes in your order are no longer available.`}
      </p>
      <button
        type="button"
        className={textButton}
        onClick={() =>
          cart.keepOnly(
            lines
              .filter((line) => !goneKeys.has(line.key))
              .map((line) => line.key),
          )
        }
      >
        Remove {gone.length === 1 ? "it" : "them"}
      </button>
    </div>
  );
  const list = (
    <ul
      className={`m-0 list-none p-0 ${compact ? "border-line border-t" : ""}`}
    >
      {lines.map((line) => (
        <Line
          key={line.key}
          line={line}
          dish={byId.get(line.itemId)}
          priced={pricedByKey.get(line.key)}
          why={goneKeys.get(line.key)}
          compact={compact}
          cart={cart}
          on={on}
        />
      ))}
    </ul>
  );
  const problemNote = problem && (
    <div
      role="alert"
      className="grid justify-items-start gap-2 rounded-[calc(var(--sf-r)*0.5)] border border-destructive px-3.5 py-3 text-[15px]"
    >
      <p className="m-0 font-semibold">{problem.message}</p>
      <span className="flex flex-wrap gap-4">
        {problem.editKeys?.slice(0, 1).map((key) => {
          const line = lines.find((one) => one.key === key);
          return line ? (
            <Link
              key={key}
              href={lineHref(line.itemId, key, on)}
              scroll={false}
              className="font-semibold text-[14px]"
            >
              Choose again
            </Link>
          ) : null;
        })}
        {problem.removeKeys && problem.removeKeys.length > 0 && (
          <button
            type="button"
            className={textButton}
            onClick={() =>
              cart.keepOnly(
                lines
                  .filter((line) => !problem.removeKeys?.includes(line.key))
                  .map((line) => line.key),
              )
            }
          >
            Remove it
          </button>
        )}
        {problem.toMenu && (
          <Link href={pages.menu} className="font-semibold text-[14px]">
            Add more items
          </Link>
        )}
      </span>
    </div>
  );
  const failedNote = check.status === "failed" && (
    <p role="alert" className="m-0 font-semibold text-[15px]">
      We could not price your order just now. Your order is saved. Please try
      again in a moment.
    </p>
  );
  const full = price.priceable && price.quote.status !== "failed";
  const prices = full ? <CartPrice price={price} /> : <Totals check={check} />;
  const toCheckout = pages.checkout && (
    // Checkout stays closed while the order does not pass.
    <Link
      href={pages.checkout}
      aria-disabled={closed || check.status !== "priced" || gone.length > 0}
      onClick={(event) => {
        if (closed || check.status !== "priced" || gone.length > 0)
          event.preventDefault();
      }}
      className={`sf-btn sf-btn-p aria-disabled:cursor-not-allowed aria-disabled:opacity-60 ${total ? "justify-between" : "justify-center"}`}
    >
      <span>Go to checkout</span>
      {total && <span>{total}</span>}
    </Link>
  );

  if (compact)
    return (
      <div className="grid gap-5">
        {/* Beside the menu, the menu page itself has said the rest. */}
        {location && !closed && <PlanStrip location={location} />}
        {oldNote}
        {goneNote}
        {list}
        {problemNote}
        {failedNote}
        {prices}
        {toCheckout}
      </div>
    );

  const count = cartCount(cart.cart);
  const delivery =
    fittingPlan(stored.plan, {
      pickup: location?.acceptsPickup !== false,
      delivery: location?.acceptsDelivery === true,
    }).fulfillment === "DELIVERY";
  const from =
    manyLocations && restaurant && location?.name
      ? `${restaurant} · ${location.name}`
      : (restaurant ?? location?.name);
  const inOrder = new Set(lines.map((line) => line.itemId));
  const more = (picks?.dishes ?? [])
    .filter((dish) => !dish.soldOut && !inOrder.has(dish.id))
    .slice(0, mostPicks);
  // The server's count, for exactly this order. A guest earns them by
  // signing in, which is said rather than promised.
  const points = full ? price.shown?.pointsToEarn : undefined;
  return (
    <>
      <p className="mt-2.5 mb-0 text-quiet">
        {count} {count === 1 ? "item" : "items"}
        {location && !closed && from
          ? ` · ${delivery ? "delivery" : "pickup"} from ${from}`
          : ""}
      </p>
      <div className="mt-[clamp(18px,2.8cqi,32px)] grid roomy:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] items-start gap-[clamp(16px,2.8cqi,36px)] *:min-w-0">
        <div className="grid gap-4 *:min-w-0">
          <NoOrders location={location} />
          {location && !closed && (
            <PlanCard
              location={location}
              restaurant={restaurant}
              manyLocations={manyLocations}
              mapsKey={mapsKey}
            />
          )}
          {oldNote}
          {goneNote}
          <section
            aria-label="Items in your order"
            className={`${coCard} gap-0 py-1.5`}
          >
            {list}
            <Link href={pages.menu} className={`${tapLink} justify-self-start`}>
              + Add more items
            </Link>
          </section>
          {problemNote}
          {failedNote}
          {more.length > 0 && picks && (
            <Picks heading={picks.heading} dishes={more} />
          )}
        </div>
        <aside
          aria-label="Order summary"
          className={`${coCard} roomy:sticky roomy:top-4`}
        >
          <h2 className="m-0 font-bold text-[20px]">Summary</h2>
          {prices}
          {full && location?.tips?.enabled && (
            <p className="m-0 text-[14px] text-quiet">
              A tip, if you leave one, is added at checkout.
            </p>
          )}
          {points !== undefined &&
            points > 0 &&
            (session.status === "signedIn" ? (
              <p className={`m-0 ${coStrip}`}>
                You will earn <b>{pointsWords(points)}</b> on this order.
              </p>
            ) : (
              session.status === "signedOut" &&
              pages.signIn &&
              pages.cart && (
                <p className={`m-0 ${coStrip}`}>
                  <Link
                    href={`${pages.signIn}?next=${encodeURIComponent(pages.cart)}`}
                    className="font-bold text-ink underline underline-offset-2"
                  >
                    Sign in
                  </Link>{" "}
                  to earn <b>{pointsWords(points)}</b> on this order.
                </p>
              )
            ))}
          {toCheckout}
        </aside>
      </div>
    </>
  );
}
