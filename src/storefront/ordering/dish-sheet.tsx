"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useCheckCart } from "@/api/generated/endpoints/cart-controller/cart-controller";
import type { Location } from "@/api/generated/model";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatMoney } from "@/lib/money";
import { Photo } from "@/storefront/photo";
import { SheetClose, sheetTitle } from "@/storefront/sheet-close";
import type { Dish, OptionGroup } from "@/storefront/site/dishes";
import { type CartLine, type NewLine, useCart } from "./cart-store";
import { NoOrders } from "./no-orders";
import {
  firstMissing,
  missing,
  rule,
  single,
  stillValid,
  toggled,
} from "./option-rules";
import { ordersOff } from "./payment-rules";

const noteLength = 500;

function Group({
  group,
  picked,
  problem,
  onPick,
}: {
  group: OptionGroup;
  picked: string[];
  problem: string | undefined;
  onPick: (choiceId: string) => void;
}) {
  const errorId = useId();
  const mine = group.choices.filter((choice) => picked.includes(choice.id));
  const full = !single(group) && group.max > 1 && mine.length >= group.max;
  return (
    <fieldset
      className="m-0 grid gap-2 border-0 p-0"
      data-group={group.id}
      aria-describedby={problem ? errorId : undefined}
    >
      <legend className="flex w-full items-center justify-between gap-3 pb-2.5 font-bold text-[18px]">
        <span>
          {group.name}
          <span className="block font-normal text-[14px] text-quiet">
            {rule(group)}
          </span>
        </span>
        <span
          className={`rounded-full px-2.5 py-0.5 font-bold text-[12px] uppercase tracking-[0.06em] ${
            group.min > 0
              ? "bg-brand text-on-brand"
              : "border border-line text-quiet"
          }`}
        >
          {group.min > 0 ? "Required" : "Optional"}
        </span>
      </legend>
      {group.choices.map((choice) => {
        const on = picked.includes(choice.id);
        const off = choice.soldOut || (full && !on);
        return (
          <label
            key={choice.id}
            className={`flex min-h-[52px] items-center gap-3 rounded-[calc(var(--sf-r)*0.5)] border px-3.5 font-semibold ${
              on ? "border-brand" : "border-line"
            } ${off ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
          >
            <input
              type={single(group) ? "radio" : "checkbox"}
              name={group.id}
              checked={on}
              disabled={off}
              onChange={() => onPick(choice.id)}
              className="size-5 accent-(--sf-pri)"
            />
            <span className="flex-1">{choice.name}</span>
            {choice.soldOut ? (
              <span className="text-[14px] text-quiet">Sold out</span>
            ) : (
              choice.price && <span className="text-quiet">{choice.price}</span>
            )}
          </label>
        );
      })}
      {problem && (
        <p
          id={errorId}
          className="m-0 font-semibold text-[15px] text-destructive"
        >
          {problem}
        </p>
      )}
    </fieldset>
  );
}

/**
 * The server's price for this dish with these choices, as text. The page
 * never adds money up: it asks the cart check, and shows nothing until the
 * answer for exactly these picks is back.
 */
function usePrice(
  locationId: string,
  dish: Dish,
  picked: string[],
  quantity: number,
  ready: boolean,
) {
  const { mutate } = useCheckCart();
  const asked = [dish.id, quantity, ...[...picked].sort()].join("|");
  const [answer, setAnswer] = useState<{ for: string; price: string }>();
  useEffect(() => {
    if (!ready) return;
    const wait = setTimeout(() => {
      mutate(
        {
          locationId,
          data: {
            fulfillment: "PICKUP",
            lines: [{ itemId: dish.id, choiceIds: picked, quantity }],
          },
        },
        {
          onSuccess: (response) => {
            const total = response.data.lines?.[0]?.lineTotal;
            if (total) setAnswer({ for: asked, price: formatMoney(total) });
          },
        },
      );
    }, 200);
    return () => clearTimeout(wait);
  }, [asked, ready, locationId, mutate, dish.id, picked, quantity]);
  return ready && answer?.for === asked ? answer.price : undefined;
}

/** A dish with its choices, a note, a quantity, and the add button. */
export function DishSheet({
  dish,
  locationId,
  line,
  onDone,
  onClose,
  closed,
}: {
  dish: Dish;
  locationId: string;
  /** Shown in place of the add button when nothing can be ordered. */
  closed?: ReactNode;
  /** The cart line being changed, when the sheet was opened from the cart. */
  line?: CartLine;
  onDone: (line: NewLine) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState(() =>
    stillValid(dish, line?.choiceIds ?? []),
  );
  const [note, setNote] = useState(line?.note ?? "");
  const [quantity, setQuantity] = useState(
    Math.min(dish.maxQuantity, Math.max(dish.minQuantity, line?.quantity ?? 1)),
  );
  const [tried, setTried] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const complete = !firstMissing(dish, picked);
  const price = usePrice(locationId, dish, picked, quantity, complete);

  function add() {
    const first = firstMissing(dish, picked);
    if (first) {
      setTried(true);
      // Take the guest to the first group that needs a choice.
      const group = body.current?.querySelector<HTMLElement>(
        `[data-group="${CSS.escape(first.id)}"]`,
      );
      group?.scrollIntoView?.({ block: "center" });
      group?.querySelector<HTMLElement>("input:not(:disabled)")?.focus();
      return;
    }
    onDone({
      itemId: dish.id,
      choiceIds: picked,
      quantity,
      ...(note.trim() ? { note: note.trim() } : {}),
    });
  }

  const problems = dish.groups.filter((group) => missing(group, picked));
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-(--sf-r) bg-card p-0 text-[17px] text-ink sm:max-w-[520px]"
      >
        {/* Rows as tall as what is in them: a photo's row would otherwise
            shrink to nothing and leave the photo on top of the dish's name. */}
        <div
          ref={body}
          className="grid auto-rows-max gap-[22px] overflow-y-auto p-[22px]"
        >
          {dish.imageUrl && (
            <div className="sf-slot -mx-[22px] -mt-[22px] aspect-[16/10]">
              <Photo
                sizes="(min-width: 640px) 520px, 100vw"
                src={dish.imageUrl}
                alt=""
                className="absolute inset-0 size-full object-cover"
              />
            </div>
          )}
          <div className={dish.imageUrl ? "" : "pr-10"}>
            <DialogTitle className={`${sheetTitle} text-[30px]`}>
              {dish.name}
            </DialogTitle>
            {dish.price && (
              <p className="mt-1.5 mb-0 font-bold text-[19px]">{dish.price}</p>
            )}
            <DialogDescription className="mt-2 mb-0 text-[17px] text-quiet">
              {dish.description ?? "Choose how you would like it."}
            </DialogDescription>
          </div>
          {dish.groups.map((group) => (
            <Group
              key={group.id}
              group={group}
              picked={picked}
              problem={tried ? missing(group, picked) : undefined}
              onPick={(id) => setPicked(toggled(group, picked, id))}
            />
          ))}
          <label className="grid gap-2 font-bold text-[18px]">
            Note for the kitchen
            <textarea
              rows={2}
              value={note}
              maxLength={noteLength}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Allergies, or anything to leave out"
              className="resize-y rounded-[calc(var(--sf-r)*0.5)] border border-line bg-page px-3.5 py-3 font-normal text-[16px] text-ink"
            />
          </label>
        </div>
        <p role="alert" className="sr-only">
          {tried && problems.length > 0
            ? `Still to choose: ${problems.map((group) => group.name).join(", ")}.`
            : ""}
        </p>
        {closed && (
          <div className="border-line border-t px-[22px] py-3.5">{closed}</div>
        )}
        {!closed && (
          <div className="flex flex-wrap items-center gap-3 border-line border-t px-[22px] py-3.5">
            {/* biome-ignore lint/a11y/useSemanticElements: a group of two buttons and a number, not a form field set */}
            <div
              role="group"
              aria-label="Quantity"
              className="flex items-center rounded-button border border-line"
            >
              <button
                type="button"
                aria-label="One fewer"
                disabled={quantity <= dish.minQuantity}
                onClick={() => setQuantity(quantity - 1)}
                className="h-[50px] w-[46px] cursor-pointer border-0 bg-transparent text-[22px] text-ink disabled:cursor-not-allowed disabled:opacity-40"
              >
                −
              </button>
              <span
                aria-live="polite"
                className="min-w-6 text-center font-bold"
              >
                {quantity}
              </span>
              <button
                type="button"
                aria-label="One more"
                disabled={quantity >= dish.maxQuantity}
                onClick={() => setQuantity(quantity + 1)}
                className="h-[50px] w-[46px] cursor-pointer border-0 bg-transparent text-[22px] text-ink disabled:cursor-not-allowed disabled:opacity-40"
              >
                +
              </button>
            </div>
            <button
              type="button"
              onClick={add}
              className="sf-btn flex-1 cursor-pointer justify-between border-0 bg-brand text-on-brand"
            >
              <span>{line ? "Update order" : "Add to order"}</span>
              {/* The price comes from the server a moment later. Its room is
                  kept, or the button would move away from under a finger. */}
              {price ? (
                <span>{price}</span>
              ) : (
                <span
                  aria-hidden="true"
                  data-room={dish.price}
                  className="invisible before:content-[attr(data-room)]"
                />
              )}
            </button>
          </div>
        )}
        <SheetClose />
      </DialogContent>
    </Dialog>
  );
}

/**
 * Opens the sheet for the dish named in the address (`?item=`), so Back
 * closes it and a link opens it. `&line=` names a cart line to change.
 */
export function DishSheetHost({
  dishes,
  locationId,
  location,
}: {
  dishes: Dish[];
  locationId: string | undefined;
  /** The location in full: says whether an order can be placed at all. */
  location?: Location;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const cart = useCart(locationId);
  const [said, setSaid] = useState("");
  const itemId = params.get("item");
  const lineKey = params.get("line");
  const dish = dishes.find((one) => one.id === itemId && !one.soldOut);
  const line = cart.cart.lines.find(
    (one) => one.key === lineKey && one.itemId === itemId,
  );

  function close() {
    const rest = new URLSearchParams(params);
    rest.delete("item");
    rest.delete("line");
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
    // Focus goes back to the dish the guest came from.
    if (itemId)
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(`[data-dish="${CSS.escape(itemId)}"]`)
          ?.focus(),
      );
  }

  return (
    <>
      <p role="status" className="sr-only">
        {said}
      </p>
      {dish && locationId && (
        <DishSheet
          // A different dish or line starts with its own choices.
          key={`${dish.id}-${line?.key ?? ""}`}
          dish={dish}
          locationId={locationId}
          line={line}
          closed={
            ordersOff(location) ? <NoOrders location={location} /> : undefined
          }
          onClose={close}
          onDone={(next) => {
            if (line) cart.replace(line.key, next);
            else cart.add(next, dish.maxQuantity);
            setSaid(
              line
                ? `${dish.name} updated in your order.`
                : `${dish.name} added to your order.`,
            );
            close();
          }}
        />
      )}
    </>
  );
}
