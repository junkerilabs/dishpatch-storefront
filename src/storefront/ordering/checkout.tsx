"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { applyFieldErrors } from "@/api/form-errors";
import { usePlaceOrder } from "@/api/generated/endpoints/checkout-controller/checkout-controller";
import type {
  Location,
  OrderQuoteResponse,
  PlaceOrderRequest,
} from "@/api/generated/model";
import type { ApiProblem } from "@/api/http";
import { useSession } from "@/api/session";
import { formatMoney } from "@/lib/money";
import type { Dish } from "@/storefront/site/dishes";
import { pages } from "@/storefront/site/pages";
import { trackHref } from "@/storefront/tracking/track-rules";
import { CardPayment } from "./card-payment";
import { checkBody } from "./cart-check";
import { cartProblem } from "./cart-problems";
import { useCart } from "./cart-store";
import {
  dropPlacedOrderLink,
  forgetAttempt,
  forgetPlacedOrder,
  idempotencyKeyFor,
  keepPlacedOrder,
  type PlacedOrder,
  placedOrder,
} from "./order-attempt";
import { couponMessage, quoteOf, useOrderQuote } from "./order-quote";
import { paymentChoices } from "./payment-rules";

const schema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(120),
  email: z.email("Enter an email address"),
  phone: z
    .string()
    .trim()
    .min(1, "Enter a phone number")
    .regex(/^[+()\d\s.-]{7,20}$/, "Enter a phone number, digits only"),
  // An amount the guest types. It is sent as typed: the page does no sums.
  tip: z
    .string()
    .trim()
    .regex(/^(\d{1,4}(\.\d{1,2})?)?$/, "Enter an amount, such as 5 or 5.50"),
  note: z.string().max(500),
  paymentMethod: z.enum(["ONLINE", "CASH_ON_PICKUP", "CASH_ON_DELIVERY"]),
});
type Values = z.infer<typeof schema>;

export type CheckoutProps = {
  dishes: Dish[];
  location: Location | undefined;
  /** The restaurant's own terms and privacy pages, when it has them. */
  legal?: { termsUrl?: string; privacyUrl?: string };
  turnstileSiteKey?: string;
};

const input =
  "min-h-[50px] w-full rounded-button border border-line bg-page px-3.5 text-[16px] text-ink aria-[invalid=true]:border-destructive";
const label = "grid gap-1.5 font-bold text-[14px]";
const errorText = "m-0 font-semibold text-[14px] text-destructive";

const money = (amount: string | undefined, currency: string | undefined) =>
  formatMoney({ amount, currency });
/** A part of the price that is there and is not zero. */
const charged = (amount: string | undefined) =>
  amount !== undefined && !/^-?0*(\.0*)?$/.test(amount);

function Totals({
  quote,
  busy,
}: {
  quote: OrderQuoteResponse | undefined;
  busy: boolean;
}) {
  if (!quote) return null;
  const { currency } = quote;
  const rows: [string, string | undefined, boolean][] = [
    ["Subtotal", quote.subtotal, true],
    ["Discount", quote.discount, charged(quote.discount)],
    ["Delivery fee", quote.deliveryFee, charged(quote.deliveryFee)],
    ["Restaurant fee", quote.restaurantFee, charged(quote.restaurantFee)],
    ["Service fee", quote.serviceFee, charged(quote.serviceFee)],
    ["Tax", quote.tax, true],
    ["Tip", quote.tip, charged(quote.tip)],
  ];
  return (
    <div className={busy ? "opacity-60" : ""} aria-busy={busy}>
      <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
        {rows.map(
          ([name, amount, show]) =>
            show &&
            amount !== undefined && (
              <div key={name} className="contents">
                <dt className="text-quiet">{name}</dt>
                <dd className="m-0">
                  {name === "Discount" && !amount.startsWith("-") ? "−" : ""}
                  {money(amount, currency)}
                </dd>
              </div>
            ),
        )}
        <dt className="font-bold text-[19px]">Total</dt>
        <dd className="m-0 font-bold text-[19px]" data-testid="total">
          {money(quote.total, currency)}
        </dd>
      </dl>
      {quote.creditCardSurcharge?.disclosure && (
        // Apart from the total, in the backend's own words.
        <p className="mt-3 mb-0 rounded-[calc(var(--sf-r)*0.5)] bg-band px-3.5 py-2.5 text-[14px]">
          {quote.creditCardSurcharge.disclosure}
          {charged(quote.creditCardSurcharge.amount) &&
            ` (${money(quote.creditCardSurcharge.amount, currency)})`}
        </p>
      )}
    </div>
  );
}

/** After the order exists: pay for it, or see that it was received. */
function Placed({
  placed,
  helpPhone,
  onAnother,
}: {
  placed: PlacedOrder;
  helpPhone: string | undefined;
  onAnother: () => void;
}) {
  const total = money(placed.totals?.total, placed.totals?.currency);
  const changed =
    placed.quotedTotal !== undefined &&
    placed.totals?.total !== undefined &&
    placed.quotedTotal !== placed.totals.total;
  const [paid, setPaid] = useState(false);
  const toPay = placed.payment === "AWAITING_CARD_PAYMENT" && !paid;
  const router = useRouter();
  const markPaid = useCallback(() => {
    setPaid(true);
    // The payment arrived: on to the order's own page, and the link is no
    // longer kept in this tab.
    const href = trackHref(placed);
    dropPlacedOrderLink();
    router.replace(href);
  }, [placed, router]);
  return (
    <div className="grid justify-items-start gap-4">
      <p role="status" className="m-0 font-bold text-[19px]">
        Order {placed.orderNumber} {toPay ? "is ready to pay" : "received"}
      </p>
      {changed && (
        <p
          role="alert"
          className="m-0 rounded-[calc(var(--sf-r)*0.5)] border border-destructive px-3.5 py-2.5"
        >
          The total changed while you were checking out. It is now {total}.
        </p>
      )}
      <p className="m-0">
        {toPay ? "Total to pay" : "Total"}: <b>{total}</b>
        {placed.payment === "CASH_DUE" && " · pay when you collect it"}
      </p>
      {toPay && placed.surchargeNote && (
        // Before the guest pays, in the backend's own words.
        <p className="m-0 rounded-[calc(var(--sf-r)*0.5)] bg-band px-3.5 py-2.5 text-[14px]">
          {placed.surchargeNote}
        </p>
      )}
      {placed.payment === "AWAITING_CARD_PAYMENT" && placed.id && (
        <CardPayment
          orderId={placed.id}
          guestToken={placed.guestToken}
          helpPhone={helpPhone}
          onPaid={markPaid}
        />
      )}
      {!toPay && (placed.guestToken || placed.id) && (
        <Link className="sf-btn sf-btn-p" href={trackHref(placed)}>
          See your order
        </Link>
      )}
      {!toPay && (
        <Link className="sf-btn sf-btn-o" href={pages.menu} onClick={onAnother}>
          Back to the menu
        </Link>
      )}
    </div>
  );
}

/**
 * Checkout on one page: who the order is for, a tip, a promo code, a note and
 * the way to pay, beside the full price from the server. Pressing the button
 * places the order once, then takes the payment here.
 */
export function Checkout({
  dishes,
  location,
  legal,
  turnstileSiteKey,
}: CheckoutProps) {
  const locationId = location?.id;
  const cart = useCart(locationId);
  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  // Delivery is not offered at checkout yet, so every order is a pickup.
  const offered = paymentChoices(location?.paymentMethods, "PICKUP");
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      email: "",
      phone: "",
      tip: "",
      note: "",
      paymentMethod: offered[0]?.value ?? "ONLINE",
    },
  });
  const { register, formState, control, setValue, getValues } = form;
  const ids = useId();

  // A signed-in customer finds their details filled in, unless they typed.
  useEffect(() => {
    if (!profile) return;
    // The profile holds a name and an email, and no phone number.
    for (const field of ["name", "email"] as const)
      if (!getValues(field) && profile[field])
        setValue(field, profile[field] ?? "");
  }, [profile, getValues, setValue]);

  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [placed, setPlaced] = useState<PlacedOrder>();
  // An order placed before a reload is still waiting here.
  useEffect(() => setPlaced(placedOrder()), []);

  const [codeTyped, setCodeTyped] = useState("");
  const [code, setCode] = useState<string>();
  const [botToken, setBotToken] = useState<string>();
  const botCheck = useRef<TurnstileInstance>(null);
  const tip = useWatch({ control, name: "tip" });
  const paymentMethod = useWatch({ control, name: "paymentMethod" });
  const tipOk = schema.shape.tip.safeParse(tip).success;

  const byId = useMemo(
    () => new Map(dishes.map((dish) => [dish.id, dish])),
    [dishes],
  );
  const lines = cart.cart.lines;
  const order = useMemo((): Omit<PlaceOrderRequest, "guest"> | undefined => {
    if (lines.length === 0) return undefined;
    return {
      ...checkBody(lines),
      paymentMethod,
      ...(tipOk && tip.trim() ? { tip: tip.trim() } : {}),
      ...(code ? { couponCode: code } : {}),
    };
  }, [lines, paymentMethod, tip, tipOk, code]);
  const quote = useOrderQuote(placed ? undefined : locationId, order);
  const shown = quoteOf(quote);
  const refusal = quote.status === "refused" ? quote.problem : undefined;
  const codeProblem = code ? couponMessage(refusal?.code) : undefined;
  const cartRefusal =
    refusal && !codeProblem
      ? cartProblem(refusal, lines, byId, (amount) =>
          money(amount, location?.currency),
        )
      : undefined;

  // Set here, not where the order is sent, so the order is kept and the cart
  // emptied even if the guest has left the page when the answer arrives.
  const quotedTotal = shown?.total;
  const surcharge = shown?.creditCardSurcharge;
  const surchargeNote = surcharge?.disclosure
    ? `${surcharge.disclosure}${charged(surcharge.amount) ? ` (${money(surcharge.amount, shown?.currency)})` : ""}`
    : undefined;
  const place = usePlaceOrder<ApiProblem>({
    mutation: {
      onSuccess: (response) => {
        const order = response.data;
        cart.clear();
        if (order.payment === "AWAITING_CARD_PAYMENT") {
          setPlaced(keepPlacedOrder(order, quotedTotal, surchargeNote));
          return;
        }
        if (
          quotedTotal !== undefined &&
          order.totals?.total !== undefined &&
          order.totals.total !== quotedTotal
        ) {
          // The price moved: say so here before the guest goes on. The
          // order's link stays in memory only.
          setPlaced({
            ...keepPlacedOrder(order, quotedTotal),
            guestToken: order.guestToken,
          });
          return;
        }
        // Nothing to pay here: straight to the order's own page.
        forgetAttempt();
        setLeaving(true);
        router.replace(trackHref(order));
      },
      // A refusal keeps the attempt's key too. The backend leaves nothing
      // behind for a refused request, so the same order sent again runs
      // again, and a changed order gets a new key of its own. Forgetting the
      // key here could make a second order after an answer that was lost.
    },
  });
  const submit = form.handleSubmit(async (values) => {
    if (!locationId || !order) return;
    const data: PlaceOrderRequest = {
      ...order,
      guest: {
        name: values.name,
        email: values.email,
        phone: values.phone,
      },
      ...(values.note.trim()
        ? { specialInstructions: values.note.trim() }
        : {}),
    };
    const key = await idempotencyKeyFor(data);
    place.mutate(
      {
        locationId,
        data,
        headers: {
          "Idempotency-Key": key,
          ...(botToken && { "X-Turnstile-Token": botToken }),
        },
      },
      {
        onError: (error) => {
          // A bot check's token works once: ask for a fresh one.
          setBotToken(undefined);
          botCheck.current?.reset();
          // The backend names fields as the request does: "guest.phone".
          applyFieldErrors(
            {
              ...error,
              errors: error.errors.map((one) => ({
                ...one,
                field: one.field?.replace(/^guest\./, ""),
              })),
            } as ApiProblem,
            form.setError,
          );
          const first = error.errors.find((one) => one.field)?.field;
          if (first)
            form.setFocus(first.replace(/^guest\./, "") as keyof Values);
        },
      },
    );
  });

  if (placed)
    return (
      <Placed
        placed={placed}
        helpPhone={location?.phone}
        onAnother={() => {
          forgetPlacedOrder();
          setPlaced(undefined);
        }}
      />
    );
  if (leaving)
    return (
      <p role="status" className="m-0 font-bold text-[19px]">
        Order received. Opening your order…
      </p>
    );
  if (lines.length === 0)
    return (
      <div className="grid justify-items-start gap-3">
        <p className="m-0 text-quiet">
          Your order is empty, so there is nothing to check out yet.
        </p>
        <Link className="sf-btn sf-btn-o" href={pages.menu}>
          See the menu
        </Link>
      </div>
    );

  const passes = quote.status === "quoted";
  const field = (name: "name" | "email" | "phone") => ({
    id: `${ids}-${name}`,
    "aria-invalid": formState.errors[name] ? true : undefined,
    "aria-describedby": formState.errors[name]
      ? `${ids}-${name}-error`
      : undefined,
    className: input,
    ...register(name),
  });
  const fieldError = (name: "name" | "email" | "phone" | "tip") =>
    formState.errors[name] && (
      <p id={`${ids}-${name}-error`} className={errorText}>
        {formState.errors[name]?.message}
      </p>
    );
  const failure =
    place.error && place.error.errors.length === 0 ? place.error : undefined;

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label="Checkout"
      className="flex flex-wrap items-start gap-[clamp(24px,3cqi,40px)]"
    >
      <div className="grid min-w-0 flex-[1_1_340px] gap-7">
        <section aria-labelledby={`${ids}-how`} className="grid gap-2">
          <h2 id={`${ids}-how`} className="sf-h m-0 text-[24px]">
            Pickup
          </h2>
          <p className="m-0 text-quiet">
            Collect it from {location?.name ?? "the restaurant"}
            {location?.address?.line1 ? `, ${location.address.line1}` : ""}.
          </p>
        </section>

        <section aria-labelledby={`${ids}-you`} className="grid gap-3.5">
          <h2 id={`${ids}-you`} className="sf-h m-0 text-[24px]">
            Your details
          </h2>
          <div className={label}>
            <label htmlFor={`${ids}-name`}>Name</label>
            <input {...field("name")} autoComplete="name" />
            {fieldError("name")}
          </div>
          <div className={label}>
            <label htmlFor={`${ids}-email`}>Email</label>
            <input
              {...field("email")}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
            />
            {fieldError("email")}
          </div>
          <div className={label}>
            <label htmlFor={`${ids}-phone`}>Phone</label>
            <input
              {...field("phone")}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
            />
            {fieldError("phone")}
          </div>
        </section>

        {location?.tips?.enabled && (
          <section aria-labelledby={`${ids}-tip`} className="grid gap-2">
            <h2 id={`${ids}-tip`} className="sf-h m-0 text-[24px]">
              Tip
            </h2>
            <div className={label}>
              <label htmlFor={`${ids}-tip-amount`}>
                Add a tip ({location.currency ?? "amount"}), if you like
              </label>
              <input
                id={`${ids}-tip-amount`}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                aria-invalid={formState.errors.tip ? true : undefined}
                aria-describedby={
                  formState.errors.tip ? `${ids}-tip-error` : undefined
                }
                className={`${input} max-w-[180px]`}
                {...register("tip", { onBlur: () => form.trigger("tip") })}
              />
              {fieldError("tip")}
            </div>
          </section>
        )}

        <section aria-labelledby={`${ids}-code`} className="grid gap-2">
          <h2 id={`${ids}-code`} className="sf-h m-0 text-[24px]">
            Promo code
          </h2>
          <div className="flex gap-2">
            <input
              aria-labelledby={`${ids}-code`}
              aria-invalid={codeProblem ? true : undefined}
              aria-describedby={`${ids}-code-says`}
              value={codeTyped}
              onChange={(event) => setCodeTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                setCode(codeTyped.trim() || undefined);
              }}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={50}
              className={`${input} min-w-0 flex-1`}
            />
            <button
              type="button"
              className="sf-btn sf-btn-o cursor-pointer bg-transparent"
              onClick={() => setCode(codeTyped.trim() || undefined)}
            >
              Apply
            </button>
          </div>
          <p id={`${ids}-code-says`} role="status" className="m-0 text-[14px]">
            {codeProblem ? (
              <span className="font-semibold text-destructive">
                {codeProblem}
              </span>
            ) : code && quote.status === "quoted" ? (
              charged(quote.quote.discount) ? (
                `${code} is applied.`
              ) : (
                `${code} is accepted, and takes nothing off this order.`
              )
            ) : (
              ""
            )}
          </p>
        </section>

        <label className={`${label} text-[16px]`}>
          Note for the kitchen
          <textarea
            rows={2}
            maxLength={500}
            placeholder="Allergies, or anything to leave out"
            className="resize-y rounded-[calc(var(--sf-r)*0.5)] border border-line bg-page px-3.5 py-3 font-normal text-[16px] text-ink"
            {...register("note")}
          />
        </label>

        {offered.length > 0 && (
          <fieldset className="m-0 grid gap-2 border-0 p-0">
            <legend className="sf-h pb-2 text-[24px]">How to pay</legend>
            {offered.map((method) => (
              <label
                key={method.value}
                className="flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[calc(var(--sf-r)*0.5)] border border-line px-3.5 font-semibold has-checked:border-brand"
              >
                <input
                  type="radio"
                  value={method.value}
                  className="size-5 accent-(--sf-pri)"
                  {...register("paymentMethod")}
                />
                {method.label}
              </label>
            ))}
          </fieldset>
        )}
      </div>

      <aside
        aria-label="Order summary"
        className="grid flex-[1_1_300px] gap-4 rounded-panel border border-line bg-card p-[22px]"
      >
        <h2 className="sf-h m-0 text-[24px]">Your order</h2>
        <ul className="m-0 grid list-none gap-2 border-line border-y p-0 py-3">
          {lines.map((line) => (
            <li key={line.key} className="flex gap-2.5">
              <span className="font-bold">{line.quantity} ×</span>
              <span>{byId.get(line.itemId)?.name ?? "A dish"}</span>
            </li>
          ))}
        </ul>
        <Totals quote={shown} busy={quote.status === "asking"} />
        {cartRefusal && (
          <p role="alert" className="m-0 font-semibold text-destructive">
            {cartRefusal.message}{" "}
            <Link href={pages.cart ?? pages.menu}>Change your order</Link>
          </p>
        )}
        {quote.status === "failed" && (
          <p role="alert" className="m-0 font-semibold">
            We could not price your order just now. Please try again in a
            moment.
          </p>
        )}
        {offered.length === 0 && (
          <p role="alert" className="m-0 font-semibold">
            This location is not taking online orders right now.
          </p>
        )}
        {turnstileSiteKey && (
          <Turnstile
            ref={botCheck}
            siteKey={turnstileSiteKey}
            onSuccess={setBotToken}
          />
        )}
        {failure && (
          <p role="alert" className="m-0 font-semibold text-destructive">
            {couponMessage(failure.code) ??
              cartProblem(failure, lines, byId, (amount) =>
                money(amount, location?.currency),
              ).message}
            {failure.requestId && (
              <span className="block font-normal text-[13px] text-quiet">
                Reference {failure.requestId}
              </span>
            )}
          </p>
        )}
        {(legal?.termsUrl || legal?.privacyUrl) && (
          <p className="m-0 text-[14px] text-quiet">
            By ordering you agree to our{" "}
            {legal.termsUrl && <a href={legal.termsUrl}>terms</a>}
            {legal.termsUrl && legal.privacyUrl && " and "}
            {legal.privacyUrl && <a href={legal.privacyUrl}>privacy policy</a>}.
          </p>
        )}
        <button
          type="submit"
          // Checkout stays closed while the order does not pass.
          disabled={!passes || place.isPending || offered.length === 0}
          className="sf-btn w-full cursor-pointer justify-between border-0 bg-brand text-on-brand disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span>
            {place.isPending
              ? "Placing your order…"
              : paymentMethod === "ONLINE"
                ? "Continue to payment"
                : "Place order"}
          </span>
          {passes && shown && <span>{money(shown.total, shown.currency)}</span>}
        </button>
        <Link
          href={pages.cart ?? pages.menu}
          className="justify-self-center font-semibold text-[15px]"
        >
          Change your order
        </Link>
      </aside>
    </form>
  );
}
