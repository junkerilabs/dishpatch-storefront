"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { getBirthdayTreat } from "@/api/generated/endpoints/birthday-treat-controller/birthday-treat-controller";
import { getGuestOrderByLink } from "@/api/generated/endpoints/guest-order-controller/guest-order-controller";
import { getMyLoyalty } from "@/api/generated/endpoints/loyalty-member-controller/loyalty-member-controller";
import { getOrder } from "@/api/generated/endpoints/order-controller/order-controller";
import type { Location, OrderResponse } from "@/api/generated/model";
import type { ApiProblem } from "@/api/http";
import { useSession } from "@/api/session";
import { askedFor } from "@/lib/asked-for";
import { DiscountRows } from "@/lib/discount-rows";
import { howPaid } from "@/lib/how-paid";
import { lineOff } from "@/lib/line-off";
import { formatMoney } from "@/lib/money";
import { midSentence } from "@/storefront/account/rewards-rules";
import { CardPayment } from "@/storefront/ordering/card-payment";
import { Fact } from "@/storefront/ordering/checkout-frame";
import { linkOnReturn } from "@/storefront/ordering/order-attempt";
import { creditTotal } from "@/storefront/ordering/payment-rules";
import { Icon } from "@/storefront/sections/icons";
import { phoneLabel } from "@/storefront/site/location-lines";
import { pages } from "@/storefront/site/pages";
import { FindOrder } from "./find-order";
import { StepDot } from "./step-dot";
import {
  askEveryMs,
  type Cancellation,
  orderIdFrom,
  orderLinkFrom,
  paymentLine,
  trackingOf,
} from "./track-rules";

/** A part of the price that is there and is not zero. */
const charged = (amount: string | undefined) =>
  amount !== undefined && !/^-?0*(\.0*)?$/.test(amount);

function useHidden() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const read = () => setHidden(document.hidden);
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, []);
  return hidden;
}

/**
 * What guests get by email for their birthday, if anything, and whether this
 * customer can still add theirs.
 */
function useBirthdayTreat(status: ReturnType<typeof useSession>["status"]) {
  const [treat, setTreat] = useState<string>();
  const [addsBirthday, setAddsBirthday] = useState(false);
  useEffect(() => {
    if (status === "loading") return;
    let current = true;
    setAddsBirthday(false);
    getBirthdayTreat()
      .then(async ({ data }) => {
        if (!current) return;
        setTreat(data.treat);
        if (!data.treat || status !== "signedIn") return;
        const standing = await getMyLoyalty();
        if (current) setAddsBirthday(!standing.data.birthMonth);
      })
      // An extra on this page: without it nothing is missing.
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [status]);
  return { treat, addsBirthday };
}

const card =
  "grid content-start gap-3.5 rounded-panel border border-line bg-card p-[clamp(18px,2.2cqi,26px)]";
/** A panel's heading: plain and bold, as on the boards. */
const panelTitle = "m-0 font-bold text-[20px]";
const tapLink =
  "inline-flex min-h-11 items-center font-semibold text-[15px] underline";

/**
 * "Your order is ready", with the word that changes in the main colour.
 * A headline with no such word is left whole.
 */
function Headline({ text }: { text: string }) {
  const parts = /^(.*\b(?:is|was) )(.+)$/.exec(text);
  if (!parts) return <>{text}</>;
  return (
    <>
      {parts[1]}
      <em>{parts[2]}</em>
    </>
  );
}

/**
 * Where an order is, for the guest who placed it. A guest opens it with the
 * order's link, a signed-in customer with the order itself. The page asks
 * for changes while it is open and stops at the last step. There is no map,
 * arrival time or card number: the backend has none.
 */
export function TrackOrder({
  location,
  restaurant,
  turnstileSiteKey,
  mapHref,
  openText,
  registerHref,
}: {
  location: Location | undefined;
  /** The map for the location's address, and "until 10 pm" when it is open. */
  mapHref?: string;
  openText?: string;
  /** Where a guest makes an account. */
  registerHref?: string;
  /** The restaurant's name, for "… canceled it". */
  restaurant?: string;
  turnstileSiteKey?: string;
}) {
  const asked = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  // An order the form found that came without a link of its own.
  const [looked, setLooked] = useState<OrderResponse>();
  const token = orderLinkFrom(asked.get("token"));
  const orderId = orderIdFrom(asked.get("order"));
  const session = useSession();
  const hidden = useHidden();
  const { treat, addsBirthday } = useBirthdayTreat(session.status);
  const [paying, setPaying] = useState(false);
  const ready = token ? true : orderId ? session.status === "signedIn" : false;

  const found = useQuery<OrderResponse, ApiProblem>({
    queryKey: ["track-order", token ?? orderId],
    queryFn: async ({ signal }) =>
      (token
        ? await getGuestOrderByLink(token, { signal })
        : await getOrder(orderId ?? "", { signal })
      ).data,
    enabled: ready,
    retry: (count, problem) => problem.status >= 500 && count < 2,
    refetchInterval: (query) =>
      query.state.status === "error"
        ? false
        : askEveryMs(
            hidden,
            query.state.data ? trackingOf(query.state.data).finished : false,
          ),
    refetchIntervalInBackground: true,
  });

  // Back from the bank's own page, without the order's link in the address.
  const fromBank = !token && !orderId && asked.has("payment_intent");
  useEffect(() => {
    const link = fromBank ? orderLinkFrom(linkOnReturn() ?? null) : undefined;
    if (link) router.replace(`${pathname}?token=${encodeURIComponent(link)}`);
  }, [fromBank, pathname, router]);

  const timeZone = location?.timeZone;
  const time = (at: string | undefined) => {
    if (!at) return undefined;
    const date = new Date(at);
    if (Number.isNaN(date.getTime())) return undefined;
    try {
      return new Intl.DateTimeFormat("en-US", {
        hour: "numeric",
        minute: "2-digit",
        timeZone,
      }).format(date);
    } catch {
      return undefined;
    }
  };
  const phone = location?.phone;
  const call = phone ? (
    <a
      href={`tel:${phone.replace(/[^+\d]/g, "")}`}
      className="font-semibold text-ink underline"
    >
      {phoneLabel(phone)}
    </a>
  ) : (
    "the restaurant"
  );

  const find = (note?: string) => (
    <FindOrder
      note={note}
      turnstileSiteKey={turnstileSiteKey}
      onFound={(order) => {
        // With its link the page is the same one the email opens: it can be
        // reloaded, it follows the order, and an unpaid order can be paid.
        if (order.guestToken && orderLinkFrom(order.guestToken))
          router.replace(
            `${pathname}?token=${encodeURIComponent(order.guestToken)}`,
          );
        else setLooked(order);
      }}
    />
  );
  if (!token && !orderId && !looked) return find();
  if (!token && orderId && session.status === "signedOut")
    return <Missing>Sign in to see this order.</Missing>;
  if (found.isError && !found.data) {
    // A link that opens nothing leads to the form, which finds the order
    // another way.
    if (token && found.error.status === 404)
      return find("Order not found. The link may be old or incorrect.");
    return (
      <Missing>
        {found.error.status === 404
          ? "Order not found. The link may be old or incorrect."
          : found.error.status === 429
            ? "Too many attempts. Wait a moment, then reload this page."
            : "Your order couldn't be loaded. Reload this page in a moment."}
      </Missing>
    );
  }
  const order = found.data ?? looked;
  if (!order) return <p className="m-0 text-quiet">Loading your order…</p>;

  const tracking = trackingOf(order);
  const totals = order.totals;
  const money = (amount: string | undefined) =>
    formatMoney({ amount, currency: totals?.currency });
  const rows: [string, string | undefined, boolean][] = [
    ["Subtotal", totals?.subtotal, true],
    ["Discount", totals?.discount, charged(totals?.discount)],
    ["Delivery fee", totals?.deliveryFee, charged(totals?.deliveryFee)],
    ["Restaurant fee", totals?.restaurantFee, charged(totals?.restaurantFee)],
    ["Service fee", totals?.serviceFee, charged(totals?.serviceFee)],
    [totals?.taxExemption ? "Tax exempt" : "Tax", totals?.tax, true],
    ["Tip", totals?.tip, charged(totals?.tip)],
    [
      "Credit card surcharge",
      totals?.creditCardSurcharge,
      charged(totals?.creditCardSurcharge),
    ],
  ];
  const isDelivery = order.fulfillment === "DELIVERY";
  // An order asked for a set time says so, in the restaurant's own time.
  const askedTime = askedFor(order.requestedTime, timeZone, new Date());
  const address = isDelivery ? order.deliveryAddress : location?.address;
  const placed = time(order.placedAt);
  const toPay =
    order.payment === "AWAITING_CARD_PAYMENT" && !tracking.cancelled;
  const surcharge = totals?.creditCardWouldAdd;

  const count = (order.lines ?? []).reduce(
    (sum, line) => sum + (line.quantity ?? 0),
    0,
  );
  const atCounter =
    !isDelivery &&
    (order.status === "READY_FOR_PICKUP" || order.status === "READY");
  const guestEmail =
    token && session.status !== "signedIn" && order.guest?.email;
  const dial = phone ? `tel:${phone.replace(/[^+\d]/g, "")}` : undefined;
  const lede = "m-0 max-w-[36em] text-[19px] text-quiet";

  return (
    <div data-order-ended={tracking.cancelled ? "" : undefined}>
      <div className="grid gap-3.5">
        <p className="sf-eb text-brand">
          Order #{order.orderNumber}
          {placed ? ` · placed at ${placed}` : ""}
        </p>
        {/* Read out when the order moves on. */}
        <div aria-live="polite" aria-atomic="true" className="-mt-0.5">
          <h1 className="sf-h m-0 text-(length:--sf-h2)">
            <Headline text={tracking.headline} />
          </h1>
        </div>
        {askedTime && !tracking.finished && (
          <p className="m-0 font-semibold" data-asked-for="">
            {isDelivery ? "Scheduled for delivery " : "Scheduled for pickup "}
            {askedTime}.
          </p>
        )}
        {tracking.detail && <p className={lede}>{tracking.detail}</p>}
        {tracking.cancellation && (
          <p className={lede}>
            {cancelledLine(tracking.cancellation, restaurant, time)}
          </p>
        )}
        {!tracking.cancelled && address?.line1 && (
          <p className={lede}>
            {isDelivery
              ? "Going to "
              : `Pick up from ${location?.name ?? "the restaurant"}, `}
            {address.line1}
            {address.city ? `, ${address.city}` : ""}.
          </p>
        )}
        {found.isError && (
          <p role="alert" className="m-0 font-semibold">
            Connection lost. Reload the page for the latest status.
          </p>
        )}
      </div>

      <div className="mt-[clamp(20px,3.2cqi,40px)] flex flex-wrap items-start gap-[clamp(16px,2.8cqi,36px)]">
        <div className="grid min-w-0 flex-[1.5_1_420px] gap-4">
          {toPay && (
            <section aria-label="Payment" className={card}>
              <h2 className={panelTitle}>Pay for your order</h2>
              {surcharge?.disclosure && (
                // Before the guest pays, in the backend's own words.
                <p className="m-0 rounded-[calc(var(--sf-r)*0.5)] bg-band px-3.5 py-2.5 text-[14px]">
                  {surcharge.disclosure}
                  {charged(surcharge.amount) && ` (${money(surcharge.amount)})`}
                </p>
              )}
              {paying ? (
                <CardPayment
                  orderId={order.id}
                  guestToken={token}
                  locationId={order.locationId}
                  onPaid={() => void found.refetch()}
                  credit={creditTotal(
                    totals?.total,
                    surcharge?.amount,
                    totals?.currency,
                    totals?.creditCardSurcharge,
                  )}
                />
              ) : (
                <>
                  {/* A payment made a moment ago can take a few seconds to
                      show, so the card form opens only when asked for. */}
                  <p className="m-0">
                    This order isn't paid yet. If you just paid, wait a moment
                    for this page to update.
                  </p>
                  <button
                    type="button"
                    onClick={() => setPaying(true)}
                    className="sf-btn sf-btn-o cursor-pointer justify-self-start bg-transparent"
                  >
                    Pay by card
                  </button>
                </>
              )}
            </section>
          )}

          {atCounter && (
            <section
              aria-label="Pickup details"
              className="flex flex-wrap items-center justify-between gap-x-7 gap-y-[18px] rounded-panel bg-brand p-[clamp(20px,3cqi,36px)] text-on-brand"
            >
              <div className="min-w-0">
                <p className="sf-eb">Give this number at the counter</p>
                <p className="sf-h mt-1.5 mb-0 text-[clamp(48px,7cqi,84px)] leading-none">
                  #{order.orderNumber}
                </p>
                <p className="mt-2.5 mb-0">
                  {[
                    order.guest?.name,
                    `${count} ${count === 1 ? "item" : "items"}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              {(mapHref || dial) && (
                <div className="flex flex-wrap gap-2.5 print:hidden">
                  {mapHref && (
                    <a className="sf-btn bg-on-brand text-brand" href={mapHref}>
                      Get directions
                    </a>
                  )}
                  {dial && (
                    <a className="sf-btn sf-btn-o" href={dial}>
                      Call {phoneLabel(phone)}
                    </a>
                  )}
                </div>
              )}
            </section>
          )}

          {tracking.cancellation && (
            <>
              <Money
                money={tracking.cancellation.money}
                byCard={howPaid(order) === "card"}
                amount={money}
                total={totals?.total}
                call={call}
              />
              {tracking.cancellation.reason && (
                <section aria-labelledby="track-why" className={card}>
                  <h2 id="track-why" className={panelTitle}>
                    Why it was canceled
                  </h2>
                  <blockquote className="m-0 border-brand border-l-4 pl-3.5">
                    <p className="m-0">{tracking.cancellation.reason}</p>
                  </blockquote>
                </section>
              )}
              <div className="flex flex-wrap gap-2.5 print:hidden">
                <Link
                  className="sf-btn sf-btn-p flex-[1_1_auto] justify-center"
                  href={pages.menu}
                >
                  Order something else
                </Link>
                {dial && (
                  <a
                    className="sf-btn sf-btn-o flex-[1_1_auto] justify-center"
                    href={dial}
                  >
                    Call {phoneLabel(phone)}
                  </a>
                )}
              </div>
            </>
          )}

          {tracking.steps.length > 0 && (
            <section aria-labelledby="track-steps" className={card}>
              <h2 id="track-steps" className={panelTitle}>
                {tracking.cancelled ? "What happened" : "Order progress"}
              </h2>
              <ol className="m-0 mt-0.5 list-none p-0">
                {tracking.steps.map((step, index) => {
                  const next = tracking.steps[index + 1];
                  return (
                    <li
                      key={step.key}
                      aria-current={step.state === "now" ? "step" : undefined}
                      className={`relative flex gap-3.5 ${next ? "pb-[22px]" : ""}`}
                    >
                      {next && (
                        <span
                          aria-hidden="true"
                          className={`absolute top-7 -bottom-0.5 left-[13px] w-1 ${next.state === "later" ? "bg-line" : "bg-brand"}`}
                        />
                      )}
                      <span className="relative flex-none" aria-hidden="true">
                        <StepDot step={step} />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 pt-0.5">
                        <span
                          className={
                            step.state === "later"
                              ? "font-medium text-quiet"
                              : "font-bold"
                          }
                        >
                          {step.label}
                          <span className="sr-only">
                            {step.key === "canceled"
                              ? ""
                              : step.state === "done"
                                ? ", done"
                                : step.state === "now"
                                  ? ", now"
                                  : ", not yet"}
                          </span>
                        </span>
                        <span className="text-[14px] text-quiet">
                          {step.state !== "later" && time(step.at)}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          {!tracking.cancelled && address?.line1 && (
            <section aria-labelledby="track-where" className={card}>
              <h2 id="track-where" className={panelTitle}>
                {isDelivery ? "Delivery details" : "Where to collect"}
              </h2>
              {isDelivery ? (
                <>
                  <Fact
                    icon={<Icon name="home" size={20} />}
                    title="Delivering to"
                    detail={[address.line1, address.line2]
                      .filter(Boolean)
                      .join(", ")}
                  />
                  {order.deliveryAddress?.instructions && (
                    <Fact
                      icon={<Icon name="check" size={20} />}
                      title="Drop-off instructions"
                      detail={order.deliveryAddress.instructions}
                    />
                  )}
                  {location?.name && (
                    <Fact
                      icon={<Icon name="pin" size={20} />}
                      title="From"
                      detail={location.name}
                    />
                  )}
                </>
              ) : (
                <>
                  <Fact
                    icon={<Icon name="pin" size={20} />}
                    title={location?.name ?? restaurant ?? "The restaurant"}
                    detail={address.line1}
                    action={
                      mapHref && (
                        <a href={mapHref} className={`${tapLink} print:hidden`}>
                          Directions
                        </a>
                      )
                    }
                  />
                  {openText && (
                    <Fact
                      icon={<Icon name="clock" size={20} />}
                      title="Open today"
                      detail={openText}
                    />
                  )}
                </>
              )}
            </section>
          )}
        </div>

        <aside
          aria-label="Order details"
          className="grid min-w-0 flex-[1_1_340px] gap-4"
        >
          <section aria-labelledby="track-order" className={card}>
            <h2 id="track-order" className={panelTitle}>
              Order #{order.orderNumber}
            </h2>
            <ul className="m-0 list-none border-line border-t p-0">
              {(order.lines ?? []).map((line) => {
                const off = lineOff(line, totals?.currency);
                return (
                  <li key={line.lineId} className="border-line border-b py-3">
                    <div className="flex justify-between gap-3">
                      <b>
                        {line.quantity} × {line.itemName}
                      </b>
                      <span className="font-bold">{money(line.lineTotal)}</span>
                    </div>
                    {off && (
                      <p className="mt-0.5 mb-0 flex justify-between gap-3 text-[14px]">
                        <span className="font-bold">{off.text}</span>
                        <span>{off.amount}</span>
                      </p>
                    )}
                    {(line.modifiers?.length ?? 0) > 0 && (
                      <p className="mt-0.5 mb-0 text-[14px] text-quiet">
                        {line.modifiers
                          ?.map((choice) => choice.choiceName)
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
            <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
              {rows.map(([name, amount, show]) =>
                !show || amount === undefined ? null : name === "Discount" ? (
                  <DiscountRows
                    key={name}
                    totals={totals ?? {}}
                    labelClass="text-quiet"
                    amountClass="m-0 text-right"
                  />
                ) : (
                  <div key={name} className="contents">
                    <dt className="text-quiet">{name}</dt>
                    <dd className="m-0 text-right">{money(amount)}</dd>
                  </div>
                ),
              )}
              <dt className="mt-1.5 border-line border-t pt-2.5 font-bold text-[19px]">
                Total
              </dt>
              <dd className="m-0 mt-1.5 border-line border-t pt-2.5 text-right font-bold text-[19px]">
                {money(totals?.total)}
              </dd>
              {charged(totals?.refunded) && (
                <div className="contents">
                  <dt className="text-quiet">Refunded</dt>
                  <dd className="m-0 text-right">{money(totals?.refunded)}</dd>
                </div>
              )}
            </dl>
            {paymentLine(order) && (
              <p className="m-0 flex items-center gap-2 text-[15px]">
                <Icon name="card" size={18} />
                <span>
                  {paymentLine(order)}
                  {order.payment === "CASH_DUE" &&
                    (isDelivery ? " on delivery" : " at pickup")}
                </span>
              </p>
            )}
            <div className="flex flex-wrap gap-2.5 print:hidden">
              {/* A canceled order has "Order something else" beside it. */}
              {!tracking.cancelled && (
                <Link
                  className="sf-btn sf-btn-p min-h-12 flex-[1_1_auto] justify-center"
                  href={pages.menu}
                >
                  Back to the menu
                </Link>
              )}
              <button
                type="button"
                className="sf-btn sf-btn-o min-h-12 flex-[1_1_auto] cursor-pointer justify-center"
                onClick={() => window.print()}
              >
                Print receipt
              </button>
            </div>
          </section>

          {guestEmail && registerHref && !tracking.cancelled && (
            <section
              aria-labelledby="track-keep"
              className="grid gap-2.5 rounded-panel bg-band p-[clamp(18px,2.2cqi,26px)] print:hidden"
            >
              <h2 id="track-keep" className={panelTitle}>
                Keep this order handy
              </h2>
              <p className="m-0 text-[15px]">
                We emailed a link to this page to {guestEmail}. Create an
                account to check out faster next time
                {treat
                  ? `, and get ${midSentence(treat)} for your birthday`
                  : ""}
                .
              </p>
              <div className="mt-1">
                <Link className="sf-btn sf-btn-o min-h-12" href={registerHref}>
                  Create an account
                </Link>
              </div>
            </section>
          )}

          {treat && addsBirthday && pages.account && !tracking.cancelled && (
            <section
              aria-labelledby="track-birthday"
              className="grid gap-2.5 rounded-panel bg-band p-[clamp(18px,2.2cqi,26px)] print:hidden"
            >
              <h2 id="track-birthday" className={panelTitle}>
                Get a birthday treat
              </h2>
              <p className="m-0 text-[15px]">
                Add your birthday and get {midSentence(treat)} by email.
              </p>
              <div className="mt-1">
                <Link
                  className="sf-btn sf-btn-o min-h-12"
                  href={`${pages.account}#birthday`}
                >
                  Add your birthday
                </Link>
              </div>
            </section>
          )}

          <section aria-labelledby="track-help" className={card}>
            <h2 id="track-help" className={panelTitle}>
              Something not right?
            </h2>
            <p className="m-0 text-[15px] text-quiet">
              Call {call} and mention order #{order.orderNumber}.
              {!tracking.finished &&
                " To change or cancel your order, call straight away."}
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Missing({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid justify-items-start gap-3">
      <h1 className="sf-h m-0 text-(length:--sf-h2)">Your order</h1>
      <p role="alert" className="m-0">
        {children}
      </p>
      <Link className="sf-btn sf-btn-o" href={pages.menu}>
        See the menu
      </Link>
    </div>
  );
}

/** "Namche Kitchen canceled it at 6:31 pm." Only what the server says. */
function cancelledLine(
  cancellation: Cancellation,
  restaurant: string | undefined,
  time: (at: string | undefined) => string | undefined,
) {
  const at = time(cancellation.at);
  const when = at ? ` at ${at}` : "";
  if (cancellation.by === "restaurant")
    return `${restaurant || "The restaurant"} canceled it${when}.`;
  if (cancellation.by === "customer") return `You canceled it${when}.`;
  return at ? `It was canceled${when}.` : "";
}

/** What the cancellation means for the guest's money, as the server reports it. */
function Money({
  money,
  byCard,
  amount,
  total,
  call,
}: {
  money: Cancellation["money"];
  /** Whether money goes back to a card, or the restaurant gave it back. */
  byCard: boolean;
  amount: (value: string | undefined) => string;
  total: string | undefined;
  call: React.ReactNode;
}) {
  const refund =
    money.kind === "refunded" || money.kind === "partly"
      ? amount(money.amount)
      : "";
  return (
    <section
      aria-labelledby="track-money"
      className="grid gap-2.5 rounded-panel border-2 border-ink bg-card p-[clamp(18px,2.4cqi,28px)]"
    >
      <h2 id="track-money" className="sf-eb flex items-center gap-2">
        <Icon name="card" size={18} />
        {money.kind === "refunded"
          ? byCard
            ? "Refund on its way"
            : "Refunded"
          : money.kind === "partly"
            ? byCard
              ? "Part refund on its way"
              : "Partly refunded"
            : money.kind === "paid"
              ? "About your payment"
              : "Nothing to pay"}
      </h2>
      {refund && (
        <p className="sf-h m-0 text-[clamp(40px,6cqi,64px)] leading-none">
          {refund}
        </p>
      )}
      <p className="m-0 text-quiet">
        {money.kind === "refunded" &&
          (byCard
            ? "Going back to the card you paid with. Banks usually show it within 3 to 5 working days."
            : "The restaurant gave this back to you.")}
        {money.kind === "partly" && (
          <>
            {byCard
              ? "Going back to the card you paid with"
              : "The restaurant gave this back to you"}
            , out of the {amount(total)} you paid.
            {byCard && " Banks usually show it within 3 to 5 working days."} If
            you expected more, call {call}.
          </>
        )}
        {money.kind === "paid" && (
          <>
            You paid {amount(total)} for this order, and no refund shows here
            yet. If it doesn't appear soon, call {call}.
          </>
        )}
        {(money.kind === "cash" || money.kind === "unpaid") &&
          "You haven't been charged."}
      </p>
    </section>
  );
}
