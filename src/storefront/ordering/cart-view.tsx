"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { CartLineResponse, Location } from "@/api/generated/model";
import { formatMoney } from "@/lib/money";
import type { Dish } from "@/storefront/site/dishes";
import { lineHref, pages } from "@/storefront/site/pages";
import { type CartCheck, useCartCheck } from "./cart-check";
import { CartPrice, cartTotal, PlanStrip, useCartPrice } from "./cart-price";
import { cartProblem, goneLines } from "./cart-problems";
import { type CartLine, cartKeptForMs, useCart } from "./cart-store";
import { NoOrders } from "./no-orders";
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
};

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
}: {
  line: CartLine;
  dish: Dish | undefined;
  priced: CartLineResponse | undefined;
  why: "gone" | "soldOut" | undefined;
  compact: boolean;
  cart: ReturnType<typeof useCart>;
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
                href={lineHref(dish.id, line.key)}
                scroll={false}
                className="font-semibold text-[14px]"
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

/**
 * "Your order": the guest's lines with the live menu's names and the
 * server's prices. Whatever no longer fits is said, with a way to fix it.
 */
export function CartView({
  dishes,
  locationId,
  currency,
  compact = false,
  location,
}: Props) {
  const cart = useCart(locationId);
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
      <div className="grid justify-items-start gap-3 border-line border-t pt-4">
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
  return (
    <div className="grid gap-5">
      {/* Beside the menu, the menu page itself has said it. */}
      {!compact && <NoOrders location={location} />}
      {location && !closed && <PlanStrip location={location} />}
      {old && (
        <p className="m-0 rounded-[calc(var(--sf-r)*0.5)] bg-band px-3.5 py-2.5 text-[15px]">
          You started this order a while ago. The menu and prices below are
          today's.
        </p>
      )}
      {gone.length > 0 && (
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
      )}
      <ul className="m-0 list-none border-line border-t p-0">
        {lines.map((line) => (
          <Line
            key={line.key}
            line={line}
            dish={byId.get(line.itemId)}
            priced={pricedByKey.get(line.key)}
            why={goneKeys.get(line.key)}
            compact={compact}
            cart={cart}
          />
        ))}
      </ul>
      {problem && (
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
                  href={lineHref(line.itemId, key)}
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
      )}
      {check.status === "failed" && (
        <p role="alert" className="m-0 font-semibold text-[15px]">
          We could not price your order just now. Your order is saved. Please
          try again in a moment.
        </p>
      )}
      {price.priceable && price.quote.status !== "failed" ? (
        <CartPrice price={price} />
      ) : (
        <Totals check={check} />
      )}
      {pages.checkout && (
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
      )}
      {!compact && (
        <Link
          href={pages.menu}
          className="justify-self-center font-semibold text-[15px]"
        >
          Add more items
        </Link>
      )}
    </div>
  );
}
