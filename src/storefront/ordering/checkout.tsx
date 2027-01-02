"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { TurnstileInstance } from "@marsidev/react-turnstile";
import { Elements } from "@stripe/react-stripe-js";
import type {
  Appearance,
  Stripe,
  StripeExpressCheckoutElementOptions,
} from "@stripe/stripe-js";
// The "pure" entry adds Stripe's script only when loadStripe is called.
import { loadStripe } from "@stripe/stripe-js/pure";
import { ChevronDown, MapPin, ShoppingBag, Tag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type FocusEvent,
  type FormEvent,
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
import { getEmailPreferences } from "@/api/generated/endpoints/order-email-settings-controller/order-email-settings-controller";
import type { Location, PlaceOrderRequest } from "@/api/generated/model";
import type { ApiProblem } from "@/api/http";
import { useSession } from "@/api/session";
import { BotCheck } from "@/components/bot-check";
import { formatMoney } from "@/lib/money";
import { pointsWords } from "@/storefront/account/rewards-rules";
import { saveProfile } from "@/storefront/account/save-profile";
import { useCustomer } from "@/storefront/customer";
import { Photo } from "@/storefront/photo";
import type { Dish } from "@/storefront/site/dishes";
import { phoneLabel } from "@/storefront/site/location-lines";
import { pages } from "@/storefront/site/pages";
import { trackHref } from "@/storefront/tracking/track-rules";
import { fieldWords, readPhone } from "../phone";
import { appearanceFrom } from "./card-look";
import { cardTypes, stripeTools, walletButtons } from "./card-only";
import { type CardFirst, CardPayment } from "./card-payment";
import { checkBody, linesOf, useCartCheck } from "./cart-check";
import { RefusedCode } from "./cart-price";
import { cartProblem } from "./cart-problems";
import { cartCount, useCart } from "./cart-store";
import {
  CardBridge,
  CardFields,
  type CardTools,
  cardToken,
  Wallets,
} from "./checkout-card";
import { DeliveryAddress, type DeliveryPlace } from "./checkout-delivery";
import {
  coArea,
  coCard,
  coChoiceBox,
  coError,
  coInput,
  coLabel,
  coLink,
  coRadio,
  coStrip,
  Fact,
  Step,
} from "./checkout-frame";
import { CheckoutLoyalty, type LoyaltyChoice } from "./checkout-loyalty";
import { OrderTime } from "./checkout-time";
import { forgetPlaces, useDeliveryPlace } from "./delivery-place";
import { NoOrders } from "./no-orders";
import {
  dropPlacedOrderLink,
  forgetAttempt,
  forgetPlacedOrder,
  idempotencyKeyFor,
  keepPlacedOrder,
  type PlacedOrder,
  placedOrderOf,
} from "./order-attempt";
import { fittingPlan, offersOf, useOrderPlan } from "./order-plan";
import {
  couponMessage,
  loyaltyMessage,
  quoteOf,
  useBetterDiscount,
  useOrderQuote,
} from "./order-quote";
import {
  charged,
  money,
  offByChoice,
  OrderTotals as Totals,
} from "./order-totals";
import {
  cardSetupOf,
  creditTotal,
  minorUnits,
  ordersOff,
  paymentChoices,
} from "./payment-rules";
import { cardFormEnded, useSavedCards } from "./saved-card-session";
import { tipFor, tipPercentages } from "./tip-rules";

const schema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(120),
  email: z.email("Enter an email address"),
  // Read with the restaurant's country when the form is sent: see readPhone.
  phone: z.string().trim().min(1, "Enter a phone number."),
  // An amount the guest types. It is sent as typed: the page does no sums.
  tip: z
    .string()
    .trim()
    .regex(/^(\d{1,4}(\.\d{1,2})?)?$/, "Enter an amount, such as 5 or 5.50"),
  note: z.string().max(500),
  dropOff: z.string().max(500),
  paymentMethod: z.enum(["ONLINE", "CASH_ON_PICKUP", "CASH_ON_DELIVERY"]),
});
// A signed-in customer orders under their account: no guest details are sent.
const signedInSchema = schema.extend({
  name: z.string(),
  email: z.string(),
  phone: z.string(),
});
type Values = z.infer<typeof schema>;

export type CheckoutProps = {
  dishes: Dish[];
  location: Location | undefined;
  /** The restaurant's name, for the line under the title. */
  restaurant?: string;
  /** The guest can order from another location, so "Change" leads there. */
  manyLocations?: boolean;
  /** The restaurant's own terms and privacy pages, when it has them. */
  legal?: { termsUrl?: string; privacyUrl?: string };
  turnstileSiteKey?: string;
  /** Google Maps' browser key, for address suggestions. */
  mapsKey?: string;
  /** When the page was asked for: "today" is worked out from it. */
  now?: Date;
};

const frame = "sf-wrap pt-[clamp(22px,3cqi,40px)] pb-16";
const tipButton =
  "grid min-h-[52px] min-w-[58px] flex-1 cursor-pointer place-items-center rounded-button border border-line bg-card px-2 py-1.5 text-ink leading-tight aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-page disabled:cursor-not-allowed disabled:opacity-60";
/** The boards give this page one size of title in every theme. */
const title = "sf-h m-0 text-[clamp(30px,3.8cqi,48px)]";

/** After the order exists: pay for it, or see that it was received. */
function Placed({
  placed,
  locationId,
  helpPhone,
  onAnother,
  more,
  card,
}: {
  placed: PlacedOrder;
  locationId: string | undefined;
  helpPhone: string | undefined;
  onAnother: () => void;
  /** There are dishes in the cart for another order. */
  more: boolean;
  /** The card was entered on checkout, before this order existed. */
  card?: Omit<CardFirst, "amount" | "currency" | "label" | "wait">;
}) {
  const total = money(placed.totals?.total, placed.totals?.currency);
  const changed =
    placed.quotedTotal !== undefined &&
    placed.totals?.total !== undefined &&
    placed.quotedTotal !== placed.totals.total;
  const [paid, setPaid] = useState(false);
  const toPay = placed.payment === "AWAITING_CARD_PAYMENT" && !paid;
  const units = minorUnits(placed.totals?.total, placed.totals?.currency);
  const credit = creditTotal(
    placed.totals?.total,
    placed.surcharge,
    placed.totals?.currency,
  );
  const cardFirst: CardFirst | undefined =
    card && units && placed.totals?.currency
      ? {
          ...card,
          amount: units,
          currency: placed.totals.currency.toLowerCase(),
          label: total,
          // A changed total is shown first: the guest presses to pay it.
          wait: changed,
        }
      : undefined;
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
        {toPay && credit && (
          <>
            , or <b>{formatMoney(credit)}</b> with a credit card
          </>
        )}
        {placed.payment === "CASH_DUE" && " · pay when you get your order"}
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
          locationId={locationId}
          helpPhone={helpPhone}
          onPaid={markPaid}
          card={cardFirst}
          credit={credit}
        />
      )}
      {toPay && more && (
        // Only when asked for: the order that waits may be the one they want.
        <p className="m-0 text-[14px] text-quiet">
          <button type="button" className={coLink} onClick={onAnother}>
            Check out your cart instead
          </button>
        </p>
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
 * Runs a field's check once the press that left the field has ended. The check
 * shows or takes away a line, and the button under the mouse would move before
 * it is let go, so that the press does nothing.
 */
function afterPress(check: () => void) {
  if (document.querySelector(":active"))
    addEventListener("mouseup", () => setTimeout(check), { once: true });
  else check();
}

/**
 * Checkout on one page, as numbered steps: how the order is handed over and
 * when, who it is for, and the way to pay, beside the order and its full
 * price from the server. Pressing the button places the order once, then
 * takes a card payment here.
 */
export function Checkout({
  dishes,
  location,
  restaurant,
  manyLocations,
  legal,
  turnstileSiteKey,
  mapsKey,
  now: asked,
}: CheckoutProps) {
  const locationId = location?.id;
  const country = location?.address?.countryCode;
  const cart = useCart(locationId);
  const session = useSession();
  const profile = useCustomer();
  const signedIn = profile !== undefined;
  // Someone who works here orders as a guest, and is told so.
  const staff = session.status === "signedIn" && !signedIn;
  const [now] = useState(() => asked ?? new Date());

  const offers = offersOf(location);
  const { pickup: offersPickup, delivery: offersDelivery } = offers;
  const stored = useOrderPlan(locationId);
  const plan = fittingPlan(stored.plan, offers, now.getTime());
  const { fulfillment, requestedTime } = plan;
  const delivery = fulfillment === "DELIVERY";
  // With the location's `cardPayment`, the card form is on this page.
  const cardSetup = useMemo(() => cardSetupOf(location), [location]);
  const offered = paymentChoices(
    location?.paymentMethods,
    fulfillment,
    cardSetup !== undefined,
  );
  const offeredKey = offered.map((one) => one.value).join();

  const form = useForm<Values>({
    resolver: zodResolver(signedIn ? signedInSchema : schema),
    defaultValues: {
      name: "",
      email: "",
      phone: "",
      tip: "",
      note: "",
      dropOff: "",
      paymentMethod: offered[0]?.value ?? "ONLINE",
    },
  });
  const { register, formState, control, setValue, getValues } = form;
  const ids = useId();

  // A way to pay that does not go with pickup, or with delivery, is let go.
  useEffect(() => {
    const ways = offeredKey.split(",") as Values["paymentMethod"][];
    if (ways[0] && !ways.includes(getValues("paymentMethod")))
      setValue("paymentMethod", ways[0]);
  }, [offeredKey, getValues, setValue]);

  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [kept, setKept] = useState<PlacedOrder>();
  // An order placed before a reload is still waiting here, for whoever placed
  // it: a sign-in or a sign-out lets it go.
  const customerId = profile?.id;
  const known = session.status !== "loading";
  useEffect(() => {
    if (known) setKept(placedOrderOf(locationId, customerId));
  }, [known, locationId, customerId]);
  const lines = cart.cart.lines;
  // A paid order has its own page. With dishes in the cart again, this is the
  // next order, not that one.
  const placed =
    kept?.payment === "PAID" && lines.length > 0 ? undefined : kept;

  // The address checked in the order details pop-up is where checkout starts.
  const keptPlace = useDeliveryPlace(locationId);
  const [place, setPlaceHere] = useState<DeliveryPlace>();
  const keepPlace = keptPlace.set;
  const setPlace = useCallback(
    (next: DeliveryPlace | undefined) => {
      setPlaceHere(next);
      if (next) keepPlace(next);
    },
    [keepPlace],
  );
  const [loyalty, setLoyalty] = useState<LoyaltyChoice>({});
  const [noteOpen, setNoteOpen] = useState(false);
  // Never ticked beforehand. A customer who already gets offers isn't asked.
  const [offersByEmail, setOffersByEmail] = useState(false);
  const [asksForOffers, setAsksForOffers] = useState(false);
  useEffect(() => {
    let current = true;
    setOffersByEmail(false);
    setAsksForOffers(known && !customerId);
    if (customerId)
      getEmailPreferences()
        .then(({ data }) => current && setAsksForOffers(!data.marketingEmails))
        // Ordering goes on without the box.
        .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [customerId, known]);
  const [codeTyped, setCodeTyped] = useState("");
  // A code applied in the cart comes along, and one applied here goes back.
  const code = plan.couponCode;
  const setCode = (next: string | undefined) =>
    stored.set({ ...plan, couponCode: next });
  const [botToken, setBotToken] = useState<string>();
  const botCheck = useRef<TurnstileInstance>(null);
  const tip = useWatch({ control, name: "tip" });
  const [tipPick, setTipPick] = useState<number | "other">();
  const paymentMethod = useWatch({ control, name: "paymentMethod" });
  const tipOk = schema.shape.tip.safeParse(tip).success;
  // Points and rewards belong to an account: signing out lets them go.
  useEffect(() => {
    if (!signedIn) setLoyalty({});
  }, [signedIn]);

  const byId = useMemo(
    () => new Map(dishes.map((dish) => [dish.id, dish])),
    [dishes],
  );
  const address = delivery ? place?.address : undefined;
  const order = useMemo((): Omit<PlaceOrderRequest, "guest"> | undefined => {
    if (lines.length === 0) return undefined;
    // A delivery has no price until the location has agreed to the address.
    if (delivery && !address) return undefined;
    return {
      ...checkBody(lines, fulfillment),
      paymentMethod,
      ...(address ? { delivery: { address } } : {}),
      ...(requestedTime ? { requestedTime } : {}),
      ...(tipOk && tip.trim() ? { tip: tip.trim() } : {}),
      ...(code ? { couponCode: code } : {}),
      ...(loyalty.rewardId ? { rewardId: loyalty.rewardId } : {}),
      ...(loyalty.redeemPoints ? { redeemPoints: loyalty.redeemPoints } : {}),
    };
  }, [
    lines,
    delivery,
    address,
    fulfillment,
    requestedTime,
    paymentMethod,
    tip,
    tipOk,
    code,
    loyalty,
  ]);
  // A code may be one guest's own, so it is checked with their details as soon
  // as they are complete: a wrong address is said before they press.
  const [name, email, phoneTyped] = useWatch({
    control,
    name: ["name", "email", "phone"],
  });
  const guest = useMemo((): PlaceOrderRequest["guest"] => {
    if (!code || signedIn || !phoneTyped.trim()) return undefined;
    const number = readPhone(phoneTyped, country);
    return number.ok &&
      schema.shape.name.safeParse(name).success &&
      schema.shape.email.safeParse(email).success
      ? { name, email, phone: number.number }
      : undefined;
  }, [code, signedIn, name, email, phoneTyped, country]);
  const quote = useOrderQuote(placed ? undefined : locationId, order, guest);
  const shown = order ? quoteOf(quote) : undefined;

  // A tip picked by percentage is that share of the subtotal, and follows
  // it. "other" is an amount the guest types.
  const tipChoices = tipPercentages(location?.tips?.percentages);
  const tipAmount =
    typeof tipPick === "number"
      ? tipFor(shown?.subtotal, shown?.currency, tipPick)
      : undefined;
  useEffect(() => {
    if (tipAmount !== undefined && getValues("tip") !== tipAmount)
      setValue("tip", tipAmount);
  }, [tipAmount, getValues, setValue]);
  // Pressing Other opens the amount field: the guest is there to type.
  const { setFocus } = form;
  useEffect(() => {
    if (tipPick === "other") setFocus("tip");
  }, [tipPick, setFocus]);
  const refusal = quote.status === "refused" ? quote.problem : undefined;
  const codeProblem = code ? couponMessage(refusal?.code) : undefined;
  const betterDiscount = useBetterDiscount(quote, code, () =>
    setCode(undefined),
  );
  const loyaltyProblem =
    loyalty.rewardId || loyalty.redeemPoints
      ? loyaltyMessage(refusal?.code)
      : undefined;
  const cartRefusal =
    refusal && !codeProblem && !loyaltyProblem
      ? cartProblem(refusal, lines, byId, (amount) =>
          money(amount, location?.currency),
        )
      : undefined;
  // Each line's name, choices and price, as the server has them.
  const check = useCartCheck(placed ? undefined : locationId, lines);
  const pricedLines =
    check.status === "priced"
      ? check.priced.lines
      : check.status === "asking"
        ? check.last?.lines
        : undefined;
  const priced = linesOf(pricedLines, lines);

  // Set here, not where the order is sent, so the order is kept and the cart
  // emptied even if the guest has left the page when the answer arrives.
  const quotedTotal = shown?.total;

  // Stripe's fields are made for the amount the guest sees, and follow it:
  // when these options change, Elements is updated with the new amount.
  // Which card it is, credit or debit, is known only once it pays. Where the
  // restaurant adds a surcharge, Stripe is told the credit card's amount: a
  // wallet's sheet then never names less than what is charged.
  const credit =
    paymentMethod === "ONLINE"
      ? creditTotal(
          shown?.total,
          shown?.creditCardSurcharge?.amount,
          shown?.currency,
        )
      : undefined;
  const cardUnits = credit?.units ?? minorUnits(shown?.total, shown?.currency);
  const cardCurrency = shown?.currency?.toLowerCase();
  const [cardStripe, setCardStripe] = useState<Promise<Stripe | null>>();
  const [cardLook, setCardLook] = useState<Appearance>();
  const [cardAmount, setCardAmount] = useState<{
    amount: number;
    currency: string;
  }>();
  // Stripe's form is made once it is known who is here, and made again only
  // when that changes or a customer's saved cards were open for too long.
  const savedCards = useSavedCards({
    locationId,
    customer: profile?.id,
    wait: session.status === "loading" || !cardSetup,
  });
  const cardForm = savedCards.form;
  const [cardProblem, setCardProblem] = useState<string>();
  const [cardBusy, setCardBusy] = useState(false);
  const [paidWith, setPaidWith] = useState<{ token: string }>();
  const cardFrame = useRef<HTMLDivElement>(null);
  const cardTools = useRef<CardTools>({ stripe: null, elements: null });
  const sentOk = useRef(false);
  // The total the guest saw when they pressed, or when a wallet's sheet
  // opened. The placed order is compared with this one, not with a price
  // that arrived while the order was on its way.
  const seenTotal = useRef<string | undefined>(undefined);
  const walletTotal = useRef<string | undefined>(undefined);
  const [walletLook, setWalletLook] =
    useState<StripeExpressCheckoutElementOptions>();
  const [walletAgain, setWalletAgain] = useState(false);
  useEffect(() => {
    // Nothing to pay, or no price yet: no card form.
    if (!cardSetup || !cardUnits || !cardCurrency || !cardForm) return;
    setCardAmount((current) =>
      current?.amount === cardUnits && current.currency === cardCurrency
        ? current
        : { amount: cardUnits, currency: cardCurrency },
    );
    setCardLook((current) => current ?? appearanceFrom(cardFrame.current));
    setWalletLook((current) => current ?? walletButtons(cardFrame.current));
    setCardStripe(
      (current) =>
        current ??
        loadStripe(cardSetup.publishableKey, {
          stripeAccount: cardSetup.stripeAccount,
          developerTools: stripeTools,
        }),
    );
  }, [cardSetup, cardUnits, cardCurrency, cardForm]);
  const cardOptions = useMemo(
    () =>
      cardAmount
        ? {
            mode: "payment" as const,
            ...cardAmount,
            allowedPaymentMethodTypes: cardTypes,
            ...(cardForm?.secret
              ? { customerSessionClientSecret: cardForm.secret }
              : {}),
            appearance: cardLook,
          }
        : undefined,
    [cardAmount, cardLook, cardForm],
  );
  /** The card form shows: there is something to pay, and Stripe is here. */
  const cardHere = Boolean(cardSetup && cardUnits && cardStripe && cardOptions);
  const surcharge = shown?.creditCardSurcharge;
  /** What to say of the surcharge beside a placed order with this total. */
  const surchargeFor = (total: string | undefined) => {
    if (!surcharge?.disclosure) return undefined;
    // Its amount was for the price shown, and is not known for another.
    if (!charged(surcharge.amount) || total !== shown?.total)
      return { surchargeNote: surcharge.disclosure };
    return {
      surchargeNote: `${surcharge.disclosure} (${money(surcharge.amount, shown?.currency)})`,
      surcharge: surcharge.amount,
    };
  };
  const place_ = usePlaceOrder<ApiProblem>({
    request: { asGuest: !signedIn },
    mutation: {
      onSuccess: (response) => {
        const order = response.data;
        cart.clear();
        forgetPlaces();
        // The time and the promo code were this order's own: the next starts
        // at as soon as possible, with no code.
        stored.set({ fulfillment });
        const quotedTotal = seenTotal.current;
        const whose = { locationId, customer: profile?.id };
        if (order.payment === "AWAITING_CARD_PAYMENT") {
          sentOk.current = true;
          setKept(
            keepPlacedOrder(order, quotedTotal, {
              ...surchargeFor(order.totals?.total),
              ...whose,
            }),
          );
          return;
        }
        if (
          quotedTotal !== undefined &&
          order.totals?.total !== undefined &&
          order.totals.total !== quotedTotal
        ) {
          // The price moved: say so here before the guest goes on. The
          // order's link stays in memory only.
          setKept({
            ...keepPlacedOrder(order, quotedTotal, whose),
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
  /**
   * The number typed here: always a guest's, and a customer's only where their
   * account has none and they gave one.
   */
  const typedNumber = (typed: string) =>
    signedIn && (profile.phone || !typed.trim())
      ? undefined
      : readPhone(typed, country);
  const send = form.handleSubmit(async (values) => {
    if (!locationId || !order) return;
    // A wallet's card is its own: only the form below has saved cards in it.
    if (
      cardHere &&
      values.paymentMethod === "ONLINE" &&
      walletTotal.current === undefined &&
      savedCards.renewIfEnded()
    )
      return setCardProblem(cardFormEnded);
    seenTotal.current = walletTotal.current ?? quotedTotal;
    walletTotal.current = undefined;
    // A number typed the usual way is sent in its full form, + and country.
    const phone = typedNumber(values.phone);
    if (phone && !phone.ok) {
      form.setError("phone", { type: "validate", message: phone.message });
      form.setFocus("phone");
      return;
    }
    // The card becomes a token before the order exists, so a card that
    // cannot be read never leaves an unpaid order behind.
    let token: string | undefined;
    setCardProblem(undefined);
    if (cardHere && values.paymentMethod === "ONLINE") {
      setCardBusy(true);
      const made = await cardToken(
        cardTools.current,
        `${window.location.origin}${pages.checkout ?? "/checkout"}`,
      );
      setCardBusy(false);
      if ("problem" in made) return setCardProblem(made.problem);
      token = made.token;
    }
    setPaidWith(token ? { token } : undefined);
    // Staff read a customer's number from the account. It is optional, so
    // the order goes on even if it could not be saved.
    if (signedIn && phone?.ok)
      await saveProfile({ phone: phone.number }).catch(() => undefined);
    const dropOff = values.dropOff.trim();
    const data: PlaceOrderRequest = {
      ...order,
      ...(order.delivery && dropOff
        ? { delivery: { ...order.delivery, instructions: dropOff } }
        : {}),
      // A signed-in customer's order is refused if it carries guest details.
      ...(signedIn
        ? {}
        : {
            guest: {
              name: values.name,
              email: values.email,
              phone: phone?.ok ? phone.number : values.phone,
            },
          }),
      ...(values.note.trim()
        ? { specialInstructions: values.note.trim() }
        : {}),
      ...(asksForOffers && offersByEmail ? { offersByEmail } : {}),
    };
    // Whose order it is goes into the key's digest, and is not sent: the
    // same lines ordered from another account are another order.
    const key = await idempotencyKeyFor({
      customer: profile?.id ?? null,
      locationId,
      data,
    });
    await place_
      .mutateAsync(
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
            // Its message is a rule for programmers, so plain words are shown.
            applyFieldErrors(
              {
                ...error,
                errors: error.errors.map((one) => ({
                  ...one,
                  field: one.field?.replace(/^guest\./, ""),
                  message: fieldWords(one.field),
                })),
              } as ApiProblem,
              form.setError,
            );
            const first = error.errors.find((one) => one.field)?.field;
            if (first)
              form.setFocus(first.replace(/^guest\./, "") as keyof Values);
          },
        },
      )
      // The refusal is shown by the page: nothing more to do with it here.
      .catch(() => undefined);
  });

  // The button and a wallet's sheet both end here. A second press while the
  // first is on its way is the same order, so it does nothing.
  const sending = useRef(false);
  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (sending.current) return;
    sending.current = true;
    try {
      await send();
    } finally {
      sending.current = false;
    }
  };

  if (placed)
    return (
      <div className={`${frame} grid gap-6`}>
        <h1 className={title}>Checkout</h1>
        <Placed
          placed={placed}
          locationId={locationId}
          helpPhone={location?.phone}
          more={lines.length > 0}
          onAnother={() => {
            forgetPlacedOrder();
            setKept(undefined);
          }}
          card={
            cardSetup && cardStripe && paidWith
              ? {
                  setup: cardSetup,
                  stripe: cardStripe,
                  token: paidWith.token,
                  returnUrl: `${window.location.origin}${pages.checkout ?? "/checkout"}`,
                }
              : undefined
          }
        />
      </div>
    );
  if (leaving)
    return (
      <div className={`${frame} grid gap-6`}>
        <h1 className={title}>Checkout</h1>
        <p role="status" className="m-0 font-bold text-[19px]">
          Order received. Opening your order…
        </p>
      </div>
    );
  // An order may still be waiting here for whoever is signed in.
  if (lines.length === 0 && !known)
    return (
      <div className={`${frame} grid gap-4`} aria-busy>
        <h1 className={title}>Checkout</h1>
      </div>
    );
  if (lines.length === 0)
    return (
      <div className={`${frame} grid justify-items-start gap-4`}>
        <h1 className={title}>Checkout</h1>
        <p className="m-0 text-quiet">Your order is empty.</p>
        <Link className="sf-btn sf-btn-o" href={pages.menu}>
          See the menu
        </Link>
      </div>
    );

  // No order can be placed: the one message, and no form to fill in for nothing.
  if (ordersOff(location))
    return (
      <div className={`${frame} grid justify-items-start gap-4`}>
        <h1 className={title}>Checkout</h1>
        <NoOrders location={location} />
        <Link className="sf-btn sf-btn-o" href={pages.menu}>
          See the menu
        </Link>
      </div>
    );

  const passes = quote.status === "quoted" && order !== undefined;
  const field = (name: "name" | "email" | "phone") => ({
    id: `${ids}-${name}`,
    "aria-invalid": formState.errors[name] ? true : undefined,
    "aria-describedby": formState.errors[name]
      ? `${ids}-${name}-error`
      : undefined,
    className: coInput,
    ...register(
      name,
      name === "phone"
        ? {
            // Say what is wrong with the number as the guest leaves it.
            onBlur: (event: FocusEvent<HTMLInputElement>) => {
              const typed = event.target.value;
              const read = typed.trim() ? readPhone(typed, country) : undefined;
              afterPress(() => {
                if (read && !read.ok)
                  form.setError("phone", {
                    type: "validate",
                    message: read.message,
                  });
                else form.clearErrors("phone");
              });
            },
          }
        : undefined,
    ),
  });
  const fieldError = (name: "name" | "email" | "phone" | "tip") =>
    formState.errors[name] && (
      <p id={`${ids}-${name}-error`} className={coError}>
        {formState.errors[name]?.message}
      </p>
    );
  const phoneField = (label: string) => (
    <div className={coLabel}>
      <label htmlFor={`${ids}-phone`}>{label}</label>
      <input
        {...field("phone")}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
      />
      {fieldError("phone")}
    </div>
  );
  const tipInput = (
    <input
      id={`${ids}-tip-amount`}
      inputMode="decimal"
      autoComplete="off"
      placeholder="0.00"
      aria-invalid={formState.errors.tip ? true : undefined}
      aria-describedby={formState.errors.tip ? `${ids}-tip-error` : undefined}
      className={`${coInput} max-w-[180px]`}
      {...register("tip", {
        onBlur: () => afterPress(() => form.trigger("tip")),
      })}
    />
  );
  const failure =
    place_.error && place_.error.errors.length === 0 ? place_.error : undefined;
  const from =
    manyLocations && restaurant && location?.name
      ? `${restaurant} · ${location.name}`
      : (restaurant ?? location?.name ?? "the restaurant");
  const who = signedIn
    ? `signed in as ${profile?.name?.trim().split(/\s+/)[0] || profile?.email || "a customer"}`
    : staff
      ? "ordering as a guest"
      : "checking out as a guest";
  const count = cartCount(cart.cart);
  const total = passes && shown ? money(shown.total, shown.currency) : "";
  const applied =
    code && quote.status === "quoted" && !codeProblem ? code : undefined;
  const switchTo = (next: "PICKUP" | "DELIVERY") => {
    // A time offered for pickup may not be offered for delivery.
    if (next !== fulfillment)
      stored.set({ fulfillment: next, couponCode: plan.couponCode });
  };
  const initials = (profile?.name || profile?.email || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <>
      <a
        href={`#${ids}-order`}
        className="flex items-center gap-2.5 border-line border-b bg-band px-[clamp(20px,4.4cqi,56px)] py-3.5 font-bold text-[15px] text-ink no-underline @min-[900px]:hidden"
      >
        <ShoppingBag size={18} aria-hidden="true" />
        <span className="flex-1">
          Show order · {count} {count === 1 ? "item" : "items"}
        </span>
        {total && <span>{total}</span>}
        <ChevronDown size={18} aria-hidden="true" />
      </a>
      <div ref={cardFrame} className={frame}>
        <h1 className={title}>Checkout</h1>
        <p className="mt-2.5 mb-[clamp(20px,3cqi,36px)] text-quiet">
          {delivery ? "Delivery" : "Pickup"} from {from} · {who}
        </p>
        <Elements
          key={cardForm?.number ?? 1}
          stripe={cardStripe ?? null}
          options={cardOptions}
        >
          <CardBridge into={cardTools} />
          <form
            onSubmit={submit}
            noValidate
            aria-label="Checkout"
            className="grid items-start gap-[clamp(16px,2.6cqi,36px)] *:min-w-0 @min-[900px]:grid-cols-[minmax(0,1.32fr)_minmax(0,1fr)]"
          >
            <div className="grid min-w-0 gap-[clamp(14px,1.4cqi,18px)]">
              <Step
                number={1}
                id={`${ids}-how`}
                title={delivery ? "Delivery details" : "Pickup details"}
              >
                {offersPickup && offersDelivery && (
                  <fieldset className="m-0 grid min-w-0 grid-cols-2 gap-1 rounded-button border-0 bg-band p-1">
                    <legend className="sr-only">Pickup or delivery</legend>
                    {(["PICKUP", "DELIVERY"] as const).map((way) => (
                      <label
                        key={way}
                        className="grid min-h-[46px] cursor-pointer place-items-center rounded-button font-bold has-checked:bg-ink has-checked:text-page has-focus-visible:outline-2 has-focus-visible:outline-ink has-focus-visible:outline-offset-2"
                      >
                        <input
                          type="radio"
                          name={`${ids}-way`}
                          className="sr-only"
                          checked={fulfillment === way}
                          onChange={() => switchTo(way)}
                        />
                        {way === "PICKUP" ? "Pickup" : "Delivery"}
                      </label>
                    ))}
                  </fieldset>
                )}
                {delivery ? (
                  <>
                    <DeliveryAddress
                      locationId={locationId}
                      countryCode={location?.address?.countryCode}
                      signedIn={signedIn}
                      place={place}
                      onPlace={setPlace}
                      mapsKey={mapsKey}
                      start={keptPlace.place?.address}
                      onInstructions={(text) => setValue("dropOff", text)}
                      onPickup={
                        offersPickup ? () => switchTo("PICKUP") : undefined
                      }
                    />
                    <label className={coLabel}>
                      Drop-off instructions (optional)
                      <textarea
                        rows={2}
                        maxLength={500}
                        className={coArea}
                        {...register("dropOff")}
                      />
                    </label>
                  </>
                ) : (
                  <Fact
                    icon={<MapPin size={18} />}
                    title={
                      manyLocations && restaurant && location?.name
                        ? `${restaurant} · ${location.name}`
                        : (location?.name ?? restaurant ?? "The restaurant")
                    }
                    detail={location?.address?.line1}
                    action={
                      manyLocations &&
                      pages.locate && (
                        <Link href={pages.locate} className={coLink}>
                          Change <span className="sr-only">the location</span>
                        </Link>
                      )
                    }
                  />
                )}
                <OrderTime
                  location={location}
                  plan={plan}
                  onPlan={stored.set}
                  now={now}
                />
              </Step>

              <Step number={2} id={`${ids}-you`} title="Your details">
                {signedIn ? (
                  <>
                    <div className="flex items-center gap-3.5">
                      <span
                        aria-hidden="true"
                        className="grid size-11 shrink-0 place-items-center rounded-full bg-brand font-bold text-[14px] text-on-brand"
                      >
                        {initials}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="m-0 font-bold">{profile?.name}</p>
                        <p className="m-0 break-words text-[14px] text-quiet">
                          {profile.email}
                        </p>
                        {profile.phone && (
                          <p className="m-0 text-[14px] text-quiet">
                            {phoneLabel(profile.phone)}
                          </p>
                        )}
                      </div>
                      {pages.account && (
                        <Link href={pages.account} className={coLink}>
                          Edit <span className="sr-only">your details</span>
                        </Link>
                      )}
                    </div>
                    {!profile.phone && (
                      <>
                        <div className="grid gap-3.5 @min-[560px]:grid-cols-2">
                          {phoneField("Mobile number (optional)")}
                        </div>
                        <p className="m-0 text-[13px] text-quiet">
                          The restaurant uses this to reach you about your
                          orders. It is saved to your account.
                        </p>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    {staff && (
                      <p className={`m-0 ${coStrip}`}>
                        You're signed in as staff, so this is a guest order.
                      </p>
                    )}
                    {!staff && pages.signIn && pages.checkout && (
                      <p className={`m-0 ${coStrip}`}>
                        Have an account?{" "}
                        <Link
                          href={`${pages.signIn}?next=${encodeURIComponent(pages.checkout)}`}
                          className="font-bold text-ink underline underline-offset-2"
                        >
                          Sign in
                        </Link>{" "}
                        to use your saved details
                        {shown?.pointsToEarn
                          ? ` and earn ${pointsWords(shown.pointsToEarn)} on this order`
                          : ""}
                        .
                      </p>
                    )}
                    <div className="grid gap-3.5 @min-[560px]:grid-cols-2">
                      <div className={coLabel}>
                        <label htmlFor={`${ids}-name`}>Full name</label>
                        <input {...field("name")} autoComplete="name" />
                        {fieldError("name")}
                      </div>
                      {phoneField("Mobile number")}
                      <div className={`${coLabel} @min-[560px]:col-span-2`}>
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
                    </div>
                    <p className="m-0 text-[13px] text-quiet">
                      The restaurant uses these to reach you about this order.
                      No account needed.
                    </p>
                  </>
                )}
                {asksForOffers && (
                  <label className="flex min-h-11 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0 accent-(--sf-pri)"
                      checked={offersByEmail}
                      onChange={(event) =>
                        setOffersByEmail(event.target.checked)
                      }
                    />
                    Email me offers from{" "}
                    {restaurant ?? location?.name ?? "the restaurant"}
                  </label>
                )}
              </Step>

              <Step number={3} id={`${ids}-pay`} title="Payment">
                {cardHere &&
                  walletLook &&
                  offered.some((one) => one.value === "ONLINE") && (
                    <Wallets
                      options={walletLook}
                      again={walletAgain && paymentMethod === "ONLINE"}
                      onCancel={() => {
                        walletTotal.current = undefined;
                      }}
                      onClick={async (event) => {
                        // A wallet pays online. Its sheet shows the total, so
                        // it opens only on a price for paying online: with
                        // another way picked, the choice moves and the guest
                        // presses again once that price is in.
                        if (getValues("paymentMethod") !== "ONLINE") {
                          setValue("paymentMethod", "ONLINE");
                          setWalletAgain(true);
                          event.reject();
                          return;
                        }
                        // A detail left out is above the button: go there.
                        const filled = await form.trigger(undefined, {
                          shouldFocus: true,
                        });
                        const phone = typedNumber(getValues("phone"));
                        if (phone && !phone.ok)
                          form.setError("phone", {
                            type: "validate",
                            message: phone.message,
                          });
                        if (filled && passes && (!phone || phone.ok)) {
                          setWalletAgain(false);
                          walletTotal.current = quotedTotal;
                          event.resolve(
                            credit && {
                              lineItems: [
                                {
                                  name: "Your order",
                                  amount: credit.units - credit.surchargeUnits,
                                },
                                {
                                  name: "Credit card surcharge",
                                  amount: credit.surchargeUnits,
                                },
                              ],
                            },
                          );
                        } else {
                          // The price is still on its way: the same words.
                          if (filled && !passes) setWalletAgain(true);
                          event.reject();
                        }
                      }}
                      onConfirm={async (event) => {
                        sentOk.current = false;
                        await submit();
                        walletTotal.current = undefined;
                        if (!sentOk.current)
                          event.paymentFailed({ reason: "fail" });
                      }}
                    />
                  )}
                {offered.length > 0 ? (
                  <div
                    role="radiogroup"
                    aria-labelledby={`${ids}-pay`}
                    className="grid gap-2.5"
                  >
                    {offered.map((method) => (
                      <div key={method.value} className={coChoiceBox}>
                        <label className="flex cursor-pointer items-start gap-3.5">
                          <input
                            type="radio"
                            value={method.value}
                            className={coRadio}
                            aria-labelledby={`${ids}-${method.value}`}
                            aria-describedby={
                              method.detail
                                ? `${ids}-${method.value}-how`
                                : undefined
                            }
                            {...register("paymentMethod")}
                          />
                          <span className="grid gap-0.5">
                            <b id={`${ids}-${method.value}`}>{method.label}</b>
                            {method.detail && (
                              <span
                                id={`${ids}-${method.value}-how`}
                                className="text-[14px] text-quiet"
                              >
                                {method.detail}
                              </span>
                            )}
                          </span>
                        </label>
                        {method.value === "ONLINE" &&
                          paymentMethod === "ONLINE" &&
                          cardHere && <CardFields problem={cardProblem} />}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p role="alert" className="m-0 font-semibold">
                    This location isn't taking online orders right now.
                  </p>
                )}
              </Step>
            </div>

            <aside
              id={`${ids}-order`}
              aria-label="Order summary"
              className={`${coCard} scroll-mt-4 @min-[900px]:sticky @min-[900px]:top-4`}
            >
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="m-0 font-bold text-[19px]">Your order</h2>
                <Link href={pages.cart ?? pages.menu} className={coLink}>
                  Edit order
                </Link>
              </div>
              <ul className="m-0 grid list-none border-line border-t p-0">
                {lines.map((line, index) => {
                  const dish = byId.get(line.itemId);
                  const server = priced?.[index];
                  const choices = (server?.choices ?? [])
                    .map((choice) => choice.choiceName)
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <li
                      key={line.key}
                      className="flex gap-3.5 border-line border-b py-3.5"
                    >
                      {dish?.imageUrl && (
                        <div className="sf-slot size-14 flex-none rounded-picture">
                          <Photo
                            sizes="56px"
                            src={dish.imageUrl}
                            alt=""
                            className="absolute inset-0 size-full object-cover"
                          />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex justify-between gap-3 font-bold">
                          <span>
                            {line.quantity} ×{" "}
                            {server?.itemName ?? dish?.name ?? "A dish"}
                          </span>
                          {server?.lineTotal && (
                            <span>{formatMoney(server.lineTotal)}</span>
                          )}
                        </div>
                        <p className="mt-0.5 mb-0 text-[14px] text-quiet">
                          {choices || (server ? "No changes" : "")}
                        </p>
                        {line.note && (
                          <p className="mt-0.5 mb-0 text-[14px] text-quiet">
                            “{line.note}”
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {noteOpen ? (
                <label className={coLabel}>
                  Note for the kitchen
                  <textarea
                    rows={2}
                    maxLength={500}
                    placeholder="Allergies, or anything to leave out"
                    className={coArea}
                    {...register("note")}
                  />
                </label>
              ) : (
                <button
                  type="button"
                  className="cursor-pointer justify-self-start border-0 bg-transparent p-0 font-bold text-[14px] text-ink"
                  onClick={() => {
                    setNoteOpen(true);
                    // Shown on the next paint: then the guest can type at once.
                    setTimeout(() => form.setFocus("note"));
                  }}
                >
                  + Add a note for the kitchen
                </button>
              )}

              {applied ? (
                <div className={`flex items-center gap-3 ${coStrip}`}>
                  <Tag
                    size={18}
                    aria-hidden="true"
                    className="shrink-0 text-brand"
                  />
                  <p role="status" className="m-0 flex-1">
                    <b>{applied}</b>{" "}
                    {offByChoice(shown)
                      ? "applied"
                      : "is valid, but doesn't lower this total"}
                  </p>
                  <button
                    type="button"
                    className={coLink}
                    onClick={() => {
                      setCode(undefined);
                      setCodeTyped("");
                    }}
                  >
                    Remove <span className="sr-only">the promo code</span>
                  </button>
                </div>
              ) : (
                <div className="grid gap-1.5">
                  <label
                    htmlFor={`${ids}-code`}
                    className="font-bold text-[14px]"
                  >
                    Promo code
                  </label>
                  <div className="flex gap-2">
                    <input
                      id={`${ids}-code`}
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
                      className={`${coInput} min-w-0 flex-1`}
                    />
                    <button
                      type="button"
                      className="sf-btn sf-btn-o cursor-pointer bg-transparent"
                      onClick={() => setCode(codeTyped.trim() || undefined)}
                    >
                      Apply
                    </button>
                  </div>
                  <p
                    id={`${ids}-code-says`}
                    role="status"
                    className={`${coError} empty:hidden`}
                  >
                    {codeProblem ?? betterDiscount}
                  </p>
                  {codeProblem && code && (
                    <RefusedCode
                      code={code}
                      onRemove={() => {
                        setCode(undefined);
                        setCodeTyped("");
                      }}
                    />
                  )}
                </div>
              )}

              {signedIn && (
                <CheckoutLoyalty
                  locationId={locationId}
                  currency={location?.currency}
                  choice={loyalty}
                  onChoice={setLoyalty}
                  earns={shown?.pointsToEarn}
                  problem={loyaltyProblem}
                />
              )}

              {location?.tips?.enabled && tipChoices.length > 0 && (
                <fieldset className="m-0 grid min-w-0 gap-2 border-0 p-0">
                  <legend className="mb-2 p-0 font-bold text-[14px]">
                    Add a tip
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {tipChoices.map((percent) => {
                      const amount = tipFor(
                        shown?.subtotal,
                        shown?.currency,
                        percent,
                      );
                      return (
                        <button
                          key={percent}
                          type="button"
                          aria-pressed={tipPick === percent}
                          // No price yet, so no amount to offer.
                          disabled={amount === undefined}
                          onClick={() => {
                            // Pressing the picked one again takes the tip off.
                            const off = tipPick === percent;
                            setTipPick(off ? undefined : percent);
                            setValue("tip", off ? "" : (amount ?? ""), {
                              shouldValidate: true,
                            });
                          }}
                          className={tipButton}
                        >
                          <b>{percent}%</b>
                          {amount !== undefined && (
                            <span className="text-[13px]">
                              {money(amount, shown?.currency)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      aria-pressed={tipPick === "other"}
                      onClick={() => {
                        const off = tipPick === "other";
                        setTipPick(off ? undefined : "other");
                        setValue("tip", "", { shouldValidate: true });
                      }}
                      className={tipButton}
                    >
                      <b>Other</b>
                    </button>
                  </div>
                  {tipPick === "other" && (
                    <div className={coLabel}>
                      <label htmlFor={`${ids}-tip-amount`}>
                        Tip amount ({location.currency ?? "amount"})
                      </label>
                      {tipInput}
                      {fieldError("tip")}
                    </div>
                  )}
                </fieldset>
              )}
              {location?.tips?.enabled && tipChoices.length === 0 && (
                <div className={coLabel}>
                  <label htmlFor={`${ids}-tip-amount`}>
                    Add a tip ({location.currency ?? "amount"})
                  </label>
                  {tipInput}
                  {fieldError("tip")}
                </div>
              )}

              <Totals
                // A refused code takes nothing off, so its price goes with it.
                quote={codeProblem && offByChoice(shown) ? undefined : shown}
                busy={quote.status === "asking"}
                tipPercent={typeof tipPick === "number" ? tipPick : undefined}
                credit={credit}
              />
              {delivery && !address && (
                <p role="status" className="m-0 text-[14px] text-quiet">
                  Enter your delivery address to see the total.
                </p>
              )}
              {cartRefusal && (
                <p role="alert" className="m-0 font-semibold text-destructive">
                  {cartRefusal.message}
                  {!cartRefusal.notTheOrder && (
                    <>
                      {" "}
                      <Link href={pages.cart ?? pages.menu}>
                        Change your order
                      </Link>
                    </>
                  )}
                </p>
              )}
              {quote.status === "failed" && (
                <p role="alert" className="m-0 font-semibold">
                  Your total couldn't be loaded. Please try again in a moment.
                </p>
              )}
              {turnstileSiteKey && (
                <BotCheck
                  ref={botCheck}
                  siteKey={turnstileSiteKey}
                  options={{ action: "guest-order" }}
                  onSuccess={setBotToken}
                  onExpire={() => setBotToken(undefined)}
                />
              )}
              {failure && (
                <p role="alert" className="m-0 font-semibold text-destructive">
                  {couponMessage(failure.code) ??
                    loyaltyMessage(failure.code) ??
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
              <button
                type="submit"
                // Checkout stays closed while the order does not pass.
                disabled={
                  !passes ||
                  formState.isSubmitting ||
                  place_.isPending ||
                  cardBusy ||
                  offered.length === 0
                }
                className="sf-btn w-full cursor-pointer flex-wrap justify-between gap-x-3 gap-y-0 whitespace-normal border-0 bg-brand py-2 text-on-brand disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="flex-[1_1_96px] text-left">
                  {cardBusy
                    ? "Checking your card…"
                    : place_.isPending
                      ? "Placing your order…"
                      : paymentMethod === "ONLINE" && !cardSetup
                        ? "Continue to payment"
                        : delivery
                          ? "Place delivery order"
                          : "Place pickup order"}
                </span>
                {total && (
                  <span className="text-right">
                    {total}
                    {credit && (
                      <span className="block text-[13px]">
                        {formatMoney(credit)} by credit card
                      </span>
                    )}
                  </span>
                )}
              </button>
              {(legal?.termsUrl || legal?.privacyUrl) && (
                <p className="m-0 text-center text-[13px] text-quiet">
                  By placing this order you agree to our{" "}
                  {legal.termsUrl && <a href={legal.termsUrl}>Terms</a>}
                  {legal.termsUrl && legal.privacyUrl && " and "}
                  {legal.privacyUrl && (
                    <a href={legal.privacyUrl}>Privacy Policy</a>
                  )}
                  .
                </p>
              )}
            </aside>
          </form>
        </Elements>
      </div>
    </>
  );
}
