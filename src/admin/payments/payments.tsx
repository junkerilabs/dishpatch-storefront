"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { CircleCheck, ExternalLink } from "lucide-react";
import Link from "next/link";
import {
  getListFlaggedPaymentsQueryKey,
  useListFlaggedPayments,
} from "@/api/generated/endpoints/flagged-payment-controller/flagged-payment-controller";
import { useGetOwnLocationFeePayer } from "@/api/generated/endpoints/location-fee-controller/location-fee-controller";
import { useGetPaymentAccount } from "@/api/generated/endpoints/payment-account-controller/payment-account-controller";
import {
  getListPayoutsQueryKey,
  listPayouts,
  useGetPaymentOverview,
} from "@/api/generated/endpoints/payout-controller/payout-controller";
import {
  getListRefundsQueryKey,
  listRefunds,
} from "@/api/generated/endpoints/recent-refund-controller/recent-refund-controller";
import type {
  Money,
  PaymentAccountResponse,
  PaymentOverviewResponse,
} from "@/api/generated/model";
import { useSession } from "@/api/session";
import { Button, buttonClass, linkClass } from "@/components/admin/button";
import { Card, CardHead, Mono } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { type Stat, StatBand } from "@/components/admin/stat-band";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { platformName } from "@/lib/platform";
import { adminHref, useScreenLocation, useWorksHere } from "../locations";
import { atLeast } from "../permissions";
import { ConnectStripe } from "./connect-stripe";
import {
  accountWords,
  bankWords,
  dayWords,
  exampleFor,
  flagWords,
  payoutStatusOf,
  refundStatus,
  requirementWords,
  STRIPE_DASHBOARD,
} from "./payments-rules";

const tableClass = "dp-table w-full text-sm";
const rowHead =
  "text-ink text-sm font-bold tracking-normal whitespace-nowrap normal-case";
const num = "text-right tabular-nums whitespace-nowrap";
const money = (amount: Money | undefined) =>
  amount ? formatMoney(amount) : "";
/** What came off a payout: shown with a minus unless it is nothing. */
const taken = (amount: Money | undefined) => {
  const text = money(amount);
  if (!text || !Number(amount?.amount)) return text;
  return Number(amount?.amount) > 0 ? `−${text}` : text.replace("-", "−");
};

/**
 * For a table wider than a phone: the keyboard can reach the box that
 * scrolls, and it has a name. A group, not a landmark.
 */
export const scrolls = (label: string) => ({
  role: "group" as const,
  "aria-label": `${label}: may scroll sideways`,
  tabIndex: 0,
});

/** A link to the owner's own Stripe Dashboard, in a new tab. */
export function StripeLink({
  children = "Open your Stripe Dashboard",
  button = false,
}: {
  children?: string;
  button?: boolean;
}) {
  return (
    <a
      href={STRIPE_DASHBOARD}
      target="_blank"
      rel="noreferrer"
      className={button ? buttonClass("outline") : linkClass}
    >
      {button ? <ExternalLink aria-hidden className="size-4" /> : null}
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/**
 * Whether card payments work at a location and where its money is. Nothing
 * here starts or changes a payout: that is done in the owner's own Stripe
 * Dashboard. A manager sees refunds and flagged payments only.
 */
export function Payments() {
  const session = useSession();
  const me = session.status === "signedIn" ? session.profile : undefined;
  const owner = atLeast(me, "OWNER");
  const { locationId, location, ready } = useScreenLocation();
  const id = locationId ?? "";
  const account = useGetPaymentAccount(id, {
    query: { enabled: ready && owner && Boolean(id) },
  });
  const state = account.data?.data;
  const words = accountWords(state);
  // Stripe has money to report only once an account takes or took payments.
  const hasMoney = state?.state === "ACTIVE" || state?.state === "RESTRICTED";

  return (
    <PageMain>
      <PageHeader
        title="Payments"
        sub={
          owner
            ? `Card payments at ${location?.name ?? "this location"} go to its own bank through Stripe`
            : `Refunds and flagged payments at ${location?.name ?? "this location"}`
        }
      >
        {owner && state ? (
          <Chip tone={words.tone}>
            {state.state === "ACTIVE" && state.payoutsEnabled !== false ? (
              <CircleCheck aria-hidden className="size-3.5" />
            ) : null}
            {words.chip}
          </Chip>
        ) : null}
        {owner && state?.accountId ? <StripeLink button /> : null}
      </PageHeader>

      {!ready || !id ? (
        <p className="text-mut" aria-busy>
          Loading…
        </p>
      ) : (
        <>
          {owner ? (
            account.isError ? (
              <ProblemNotice
                title="The Stripe account could not be loaded"
                error={account.error}
                onRetry={() => account.refetch()}
              />
            ) : !state ? (
              <p className="text-mut" aria-busy>
                Loading the Stripe account…
              </p>
            ) : (
              <AccountNotice
                account={state}
                zone={location?.timeZone}
                locationId={id}
              />
            )
          ) : null}

          {owner && hasMoney ? <Overview locationId={id} /> : null}

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
            {owner && hasMoney ? (
              <Payouts locationId={id} />
            ) : (
              <Refunds locationId={id} zone={location?.timeZone} wide />
            )}
            <div className="grid min-w-0 gap-4">
              <NeedsYou locationId={id} account={owner ? state : undefined} />
              {owner && hasMoney ? (
                <Refunds locationId={id} zone={location?.timeZone} />
              ) : null}
              {owner ? <Example locationId={id} /> : null}
            </div>
          </div>
        </>
      )}
    </PageMain>
  );
}

/** What stands in the way of card payments or payouts, and what to do next. */
export function AccountNotice({
  account,
  zone,
  locationId,
}: {
  account: PaymentAccountResponse;
  zone: string | undefined;
  locationId: string;
}) {
  const words = accountWords(account);
  const needs = requirementWords(account.requirementsDue);
  if (!words.title) return null;
  return (
    <Notice tone={words.notice} quiet title={words.title}>
      <p>
        {account.state === "DISCONNECTED" && account.disconnectedAt
          ? `It was disconnected on ${formatDate(account.disconnectedAt, zone, { dateStyle: "long" })}. `
          : ""}
        {words.next}
      </p>
      {needs.length > 0 &&
      (account.state === "RESTRICTED" || account.state === "ACTIVE") ? (
        <>
          <p className="mt-2 font-semibold">Stripe still needs:</p>
          <ul className="mt-1 list-disc pl-5">
            {needs.map((need) => (
              <li key={need}>{need}</li>
            ))}
          </ul>
        </>
      ) : null}
      <ConnectStripe locationId={locationId} account={account} />
    </Notice>
  );
}

function overviewStats(overview: PaymentOverviewResponse): Stat[] {
  const next = overview.nextPayout;
  const month = overview.month;
  const since = dayWords(month?.from, "long").replace(/^\w+, /, "");
  return [
    {
      label: "Next payout",
      value: next ? money(next.amount) : "None yet",
      note: next
        ? [
            dayWords(next.arrivalDate, "long"),
            bankWords(next.bank) ? `to ${bankWords(next.bank)}` : "",
          ]
            .filter(Boolean)
            .join(" ")
        : "Nothing is on its way to the bank",
    },
    {
      label: "Still being processed",
      // One line per currency, never added together.
      value:
        (overview.processing ?? []).length > 0
          ? overview.processing?.map((one) => (
              <span key={one.currency} className="block">
                {money(one)}
              </span>
            ))
          : "Nothing",
      note: "Card payments Stripe has not released yet",
    },
    ...(month?.paidOut
      ? [
          {
            label: "Paid out this month",
            value: money(month.paidOut),
            note:
              month.payouts === undefined
                ? undefined
                : `${month.payouts} ${month.payouts === 1 ? "payout" : "payouts"}${since ? ` since ${since}` : ""}`,
          },
        ]
      : []),
    ...(month?.processingFees
      ? [
          {
            label: "Card processing this month",
            value: money(month.processingFees),
            note: month.cardSales
              ? `on ${money(month.cardSales)} of card sales`
              : undefined,
          },
        ]
      : []),
  ];
}

function Overview({ locationId }: { locationId: string }) {
  const overview = useGetPaymentOverview(locationId);
  if (overview.isError)
    return (
      <ProblemNotice
        title="The payout totals could not be loaded"
        error={overview.error}
        onRetry={() => overview.refetch()}
      />
    );
  if (!overview.data) return null;
  const data = overview.data.data;
  const failed = data.nextPayout?.status === "FAILED";
  return (
    <>
      <StatBand stats={overviewStats(data)} label="Payouts and this month" />
      {failed ? (
        <Notice title="The bank refused the last payout">
          <p>
            {data.nextPayout?.failureReason ??
              "Stripe did not say why. Check the bank account in your Stripe Dashboard."}
          </p>
          <p className="mt-2">
            <StripeLink>Fix the bank account in Stripe</StripeLink>
          </p>
        </Notice>
      ) : null}
    </>
  );
}

/** The payouts to the location's bank, ten at a time, each opening its own page. */
function Payouts({ locationId }: { locationId: string }) {
  const pages = useInfiniteQuery({
    queryKey: [...getListPayoutsQueryKey(locationId), "pages"],
    queryFn: ({ pageParam, signal }) =>
      listPayouts(locationId, { size: 10, cursor: pageParam }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.data.nextCursor || undefined,
  });
  const payouts = pages.data?.pages.flatMap((page) => page.data.payouts ?? []);
  const bank = bankWords(
    payouts?.find((one) => one.payout?.bank)?.payout?.bank,
  );

  return (
    <Card aria-labelledby="pay-payouts" className="min-w-0">
      <CardHead
        id="pay-payouts"
        title="Payouts"
        sub={bank ? `To ${bank}` : "What Stripe sent to the bank"}
      />
      {pages.isError && !payouts ? (
        <div className="px-4 pb-4">
          <ProblemNotice error={pages.error} onRetry={() => pages.refetch()} />
        </div>
      ) : !payouts ? (
        <p className="text-mut px-4 pb-4" aria-busy>
          Loading the payouts…
        </p>
      ) : payouts.length === 0 ? (
        <p className="text-ink2 px-4 pb-4 text-sm">
          No payout yet. The first one is sent a few days after the first card
          payment.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto" {...scrolls("Payouts")}>
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col" className={num}>
                    Payments
                  </th>
                  <th scope="col" className={num}>
                    Card sales
                  </th>
                  <th scope="col" className={num}>
                    Fees
                  </th>
                  <th scope="col" className={num}>
                    Refunds
                  </th>
                  <th scope="col" className={num}>
                    Paid to you
                  </th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map(({ payout, parts }) => {
                  const status = payoutStatusOf(payout);
                  return (
                    <tr key={payout?.id}>
                      <th scope="row" className={rowHead}>
                        <Link
                          href={adminHref(
                            `/payments/payouts/${payout?.id}`,
                            locationId,
                          )}
                          className="underline underline-offset-[3px]"
                        >
                          {dayWords(payout?.arrivalDate) || "No date"}
                        </Link>
                      </th>
                      <td className={num}>{parts?.payments ?? ""}</td>
                      <td className={num}>{money(parts?.sales)}</td>
                      <td className={num}>{taken(parts?.fees)}</td>
                      <td className={num}>{taken(parts?.refunds)}</td>
                      <td className={`${num} font-bold`}>
                        {money(payout?.amount)}
                      </td>
                      <td>
                        <Chip tone={status.tone}>{status.label}</Chip>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {pages.hasNextPage ? (
            <div className="p-4">
              <Button
                small
                busy={pages.isFetchingNextPage}
                onClick={() => void pages.fetchNextPage()}
              >
                {pages.isFetchingNextPage ? "Loading…" : "Show older payouts"}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}

/** Refunds at the location across its orders, newest first. */
function Refunds({
  locationId,
  zone,
  wide = false,
}: {
  locationId: string;
  zone: string | undefined;
  /** The main column, for a manager: more of them at once. */
  wide?: boolean;
}) {
  const size = wide ? 20 : 5;
  const pages = useInfiniteQuery({
    queryKey: [...getListRefundsQueryKey({ locationId, size }), "pages"],
    queryFn: ({ pageParam, signal }) =>
      listRefunds({ locationId, size, cursor: pageParam }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.data.nextCursor || undefined,
  });
  const refunds = pages.data?.pages.flatMap((page) => page.data.refunds ?? []);

  return (
    <Card aria-labelledby="pay-refunds" className="min-w-0">
      <CardHead id="pay-refunds" title="Recent refunds" />
      {pages.isError && !refunds ? (
        <div className="px-4 pb-4">
          <ProblemNotice error={pages.error} onRetry={() => pages.refetch()} />
        </div>
      ) : !refunds ? (
        <p className="text-mut px-4 pb-4" aria-busy>
          Loading the refunds…
        </p>
      ) : refunds.length === 0 ? (
        <p className="text-ink2 px-4 pb-4 text-sm">No refunds so far.</p>
      ) : (
        <>
          <ul className="m-0 list-none p-0">
            {refunds.map((refund) => {
              const status = refund.status
                ? refundStatus[refund.status]
                : undefined;
              return (
                <li
                  key={refund.id}
                  className="border-line grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 border-t px-4 py-2.5 text-sm"
                >
                  <Link
                    href={adminHref(`/orders/${refund.orderId}`, locationId)}
                    className="underline underline-offset-[3px]"
                  >
                    <Mono>{refund.orderNumber ?? "Order"}</Mono>
                    <span className="sr-only">: open the order</span>
                  </Link>
                  <span className="text-ink2 [overflow-wrap:anywhere]">
                    {refund.reason || "No reason given"}
                    {refund.source === "STRIPE_DASHBOARD"
                      ? " · made in Stripe"
                      : ""}
                  </span>
                  <b className="text-right tabular-nums">
                    {money(refund.amount)}
                  </b>
                  <span className="text-mut col-span-2 text-[13px]">
                    {formatDate(refund.requestedAt, zone)}
                  </span>
                  <span className="text-right">
                    {status && refund.status !== "SUCCEEDED" ? (
                      <Chip tone={status.tone}>{status.label}</Chip>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
          {pages.hasNextPage ? (
            <div className="border-line border-t p-4">
              <Button
                small
                busy={pages.isFetchingNextPage}
                onClick={() => void pages.fetchNextPage()}
              >
                {pages.isFetchingNextPage ? "Loading…" : "Show older refunds"}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}

/** What is waiting for a person: payments flagged for a look. */
function NeedsYou({
  locationId,
  account,
}: {
  locationId: string;
  account: PaymentAccountResponse | undefined;
}) {
  const query = { size: 50 };
  const worksHere = useWorksHere();
  const flagged = useListFlaggedPayments(query, {
    query: {
      queryKey: getListFlaggedPaymentsQueryKey(query),
      enabled: worksHere,
    },
  });
  // The list covers all the person's locations: this screen is about one.
  const here = flagged.data?.data.content.filter(
    (flag) => flag.locationId === locationId,
  );
  const stripeNeeds = requirementWords(account?.requirementsDue).length > 0;
  const count = (here?.length ?? 0) + (stripeNeeds ? 1 : 0);

  return (
    <Card aria-labelledby="pay-needs" className="min-w-0">
      <CardHead id="pay-needs" title="Needs you">
        {count > 0 ? (
          <Chip tone="acc">
            {count}
            <span className="sr-only"> {count === 1 ? "thing" : "things"}</span>
          </Chip>
        ) : null}
      </CardHead>
      <div className="grid gap-3 px-4 pb-4 text-sm">
        {flagged.isError ? (
          <ProblemNotice
            title="Flagged payments could not be loaded"
            error={flagged.error}
            onRetry={() => flagged.refetch()}
          />
        ) : !here && !worksHere ? (
          <p className="text-ink2">
            Flagged payments are for the restaurant’s own people.
          </p>
        ) : !here ? (
          <p className="text-mut" aria-busy>
            Loading…
          </p>
        ) : count === 0 ? (
          <p className="text-ink2">Nothing needs you right now.</p>
        ) : null}
        {stripeNeeds ? (
          <div>
            <p className="font-bold">Stripe is waiting for details</p>
            <p className="text-ink2">
              See what it asks for at the top of this page.
            </p>
          </div>
        ) : null}
        {here?.map((flag) => (
          <div key={flag.paymentId}>
            <p className="font-bold">
              A payment of{" "}
              {formatMoney({ amount: flag.amount, currency: flag.currency })}{" "}
              was flagged
            </p>
            <p className="text-ink2">{flagWords(flag)}</p>
            {flag.orderId ? (
              <Link
                href={adminHref(`/orders/${flag.orderId}`, locationId)}
                className={linkClass}
              >
                Open the order
              </Link>
            ) : null}
          </div>
        ))}
        {here?.length ? (
          <Link
            href={adminHref("/payments/flagged", locationId)}
            className={buttonClass("outline")}
          >
            Clear flagged payments
          </Link>
        ) : null}
      </div>
    </Card>
  );
}

/**
 * How the money splits on the server's example order. It is shown only when
 * the server sends an example for who pays the fees at this location.
 */
function Example({ locationId }: { locationId: string }) {
  const fees = useGetOwnLocationFeePayer(locationId);
  const data = fees.data?.data;
  const example = exampleFor(data?.surchargeGap, data?.effectiveFeePayer);
  // Each amount is the server's: a missing one leaves its row out.
  const rows: [string, string | undefined, boolean][] = example
    ? [
        ["Guest pays", example.customerPays, false],
        [
          `Service fee, paid by the guest to ${platformName}`,
          example.serviceFee,
          false,
        ],
        ["Credit card surcharge", example.creditCardSurcharge, false],
        [`${platformName} fee`, example.dishpatchFee, false],
        ["Card processing, about", example.estimatedProcessingFee, false],
        ["You keep", example.restaurantKeeps, true],
      ]
    : [];
  const shown = rows.filter(([, amount]) => amount !== undefined);
  if (shown.length === 0) return null;
  const usd = (amount: string | undefined) =>
    formatMoney({ amount, currency: "USD" });
  return (
    <Card aria-labelledby="pay-example" className="min-w-0">
      <CardHead
        id="pay-example"
        title="How the money splits on a $40 order"
        sub="Paid by credit card"
      />
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 px-4 text-sm">
        {shown.map(([label, amount, total]) => (
          <div key={label} className={`contents ${total ? "font-bold" : ""}`}>
            <dt className={total ? "" : "text-mut"}>{label}</dt>
            <dd className="m-0 text-right tabular-nums">{usd(amount)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-mut px-4 pt-2 pb-4 text-[13px]">
        Tax and tip left out. No commission is taken from the order.
      </p>
    </Card>
  );
}
