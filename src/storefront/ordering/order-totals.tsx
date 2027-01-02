import type { OrderQuoteResponse } from "@/api/generated/model";
import { DiscountRows } from "@/lib/discount-rows";
import { formatMoney } from "@/lib/money";
import type { CreditTotal } from "./payment-rules";

export const money = (
  amount: string | undefined,
  currency: string | undefined,
) => formatMoney({ amount, currency });
/** A part of the price that is there and is not zero. */
export const charged = (amount: string | undefined) =>
  amount !== undefined && !/^-?0*(\.0*)?$/.test(amount);

const cents = (amount: string | undefined) =>
  Math.abs(Math.round(Number(amount ?? 0) * 100));
/** Whether more is off than the discounts that come off by themselves. */
export const offByChoice = (quote: OrderQuoteResponse | undefined) =>
  cents(quote?.discount) >
  (quote?.automaticDiscounts ?? []).reduce(
    (sum, { amount }) => sum + cents(amount),
    0,
  );

export function OrderTotals({
  quote,
  busy,
  tipPercent,
  credit,
}: {
  quote: OrderQuoteResponse | undefined;
  busy: boolean;
  /** The percentage the guest picked for the tip, named beside it. */
  tipPercent?: number;
  /** What a credit card pays, when it is not the total. */
  credit?: CreditTotal;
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
    [
      tipPercent === undefined ? "Tip" : `Tip · ${tipPercent}%`,
      quote.tip,
      charged(quote.tip),
    ],
  ];
  return (
    <div className={busy ? "opacity-60" : ""} aria-busy={busy}>
      <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-3 gap-y-2">
        {rows.map(([name, amount, show]) =>
          !show || amount === undefined ? null : name === "Discount" ? (
            <DiscountRows
              key={name}
              totals={quote}
              labelClass="text-quiet"
              amountClass="m-0 text-right"
            />
          ) : (
            <div key={name} className="contents">
              <dt className="text-quiet">{name}</dt>
              <dd className="m-0 text-right">{money(amount, currency)}</dd>
            </div>
          ),
        )}
        {/* One row, so the line above it runs unbroken from edge to edge. */}
        <div className="col-span-2 mt-2 flex justify-between gap-3 border-line border-t pt-3.5 font-bold text-[19px]">
          <dt>Total</dt>
          <dd className="m-0 text-right" data-testid="total">
            {money(quote.total, currency)}
          </dd>
        </div>
        {credit && (
          <div className="col-span-2 flex justify-between gap-3 font-bold">
            <dt>Total with a credit card</dt>
            <dd className="m-0 text-right">{formatMoney(credit)}</dd>
          </div>
        )}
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
