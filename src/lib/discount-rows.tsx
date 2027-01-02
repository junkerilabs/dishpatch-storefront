import { formatMoney } from "./money";

type Totals = {
  currency?: string;
  discount?: string;
  automaticDiscounts?: { name?: string; amount?: string }[];
};

/**
 * What is off an order, for its list of amounts. A discount that comes off by
 * itself is named: in the place of "Discount" when nothing else is off, and
 * under it otherwise. The amounts are the server's, none is worked out here.
 */
export function DiscountRows({
  totals: { currency, discount, automaticDiscounts: named = [] },
  labelClass,
  amountClass,
}: {
  totals: Totals;
  labelClass: string;
  amountClass?: string;
}) {
  if (!discount || Number(discount) === 0) return null;
  const only =
    named.length === 1 && Number(named[0]?.amount) === Number(discount)
      ? named[0]
      : undefined;
  const sign = discount.startsWith("-") ? "" : "−";
  return (
    <>
      <div className="contents">
        <dt className={labelClass}>{only?.name ?? "Discount"}</dt>
        <dd className={amountClass}>
          {sign}
          {formatMoney({ amount: discount, currency })}
        </dd>
      </div>
      {only
        ? null
        : named.map(({ name, amount }) => (
            <div key={name} className="contents text-[13px]">
              <dt className={`${labelClass} pl-3`}>{name}</dt>
              <dd className={`${amountClass ?? ""} ${labelClass}`}>
                {formatMoney({ amount, currency })}
              </dd>
            </div>
          ))}
    </>
  );
}
