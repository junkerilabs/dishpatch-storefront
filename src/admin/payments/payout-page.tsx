"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useGetPayout } from "@/api/generated/endpoints/payout-controller/payout-controller";
import type { Money } from "@/api/generated/model";
import { useSession } from "@/api/session";
import { Card, CardHead, Mono } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { DetailList } from "@/components/admin/detail-list";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { adminHref, useScreenLocation } from "../locations";
import { atLeast } from "../permissions";
import { StripeLink, scrolls } from "./payments";
import {
  arrivalWords,
  bankWords,
  dayWords,
  entryKind,
  payoutStatusOf,
} from "./payments-rules";

const money = (amount: Money | undefined) =>
  amount ? formatMoney(amount) : "";
const num = "text-right tabular-nums whitespace-nowrap";

/** One payout: when it arrives, in which bank, and what adds up to it. */
export function PayoutPage() {
  const payoutId = useParams<{ id: string }>().id;
  const session = useSession();
  const me = session.status === "signedIn" ? session.profile : undefined;
  const { locationId, location, ready } = useScreenLocation();
  const owner = atLeast(me, "OWNER");
  const detail = useGetPayout(locationId ?? "", payoutId, {
    query: { enabled: ready && owner && Boolean(locationId) },
  });
  const data = detail.data?.data;
  const payout = data?.payout;
  const parts = data?.parts;
  const status = payoutStatusOf(payout);
  const back = adminHref("/payments", locationId);

  const crumb = (
    <nav aria-label="Breadcrumb" className="text-sm">
      <Link href={back} className="underline underline-offset-[3px]">
        Payments
      </Link>
      <span className="text-mut"> / Payout</span>
    </nav>
  );

  if (!owner)
    return (
      <PageMain>
        {crumb}
        <PageHeader title="Payout" />
        <Notice tone="info" quiet title="Only owners can see payouts">
          <p>Refunds and flagged payments are in Payments.</p>
        </Notice>
      </PageMain>
    );
  if (!data)
    return (
      <PageMain>
        {crumb}
        <PageHeader title="Payout" />
        {detail.isError ? (
          <ProblemNotice
            title="Payout could not be loaded"
            error={detail.error}
            onRetry={() => detail.refetch()}
          />
        ) : (
          <p className="text-mut" aria-busy>
            Loading payout…
          </p>
        )}
      </PageMain>
    );

  // What adds up to the payout, each as the server sent it. A part the
  // server left out is not shown.
  const sums: [string, Money | undefined][] = [
    ["Card sales", parts?.sales],
    ["Fees", parts?.fees],
    ["Refunds", parts?.refunds],
    ["Disputes", parts?.disputes],
    ["Other", parts?.other],
  ];
  return (
    <PageMain>
      {crumb}
      <PageHeader
        title={`Payout of ${money(payout?.amount)}`}
        sub={
          <>
            {arrivalWords(payout)} ·{" "}
            <Chip tone={status.tone}>{status.label}</Chip>
          </>
        }
      >
        <StripeLink button />
      </PageHeader>

      {payout?.status === "FAILED" ? (
        <Notice title="Payout rejected by bank">
          <p>{payout.failureReason ?? "No reason given."}</p>
          <p className="mt-2">
            <StripeLink>Check bank account in Stripe</StripeLink>
          </p>
        </Notice>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card aria-labelledby="payout-sum" className="min-w-0">
          <CardHead id="payout-sum" title="Summary" />
          <DetailList
            rows={[
              ["Location", location?.name ?? ""],
              ["Bank", bankWords(payout?.bank) ?? "Not available"],
              [
                payout?.status === "PAID" ? "Arrived" : "Expected",
                dayWords(payout?.arrivalDate) || "No date yet",
              ],
              ...(parts?.payments !== undefined
                ? ([["Card payments", String(parts.payments)]] as [
                    string,
                    string,
                  ][])
                : []),
              ...sums
                .filter(([, amount]) => amount)
                .map(([label, amount]): [string, string] => [
                  label,
                  money(amount),
                ]),
              ["Net payout", <b key="paid">{money(payout?.amount)}</b>],
            ]}
          />
        </Card>

        <Card aria-labelledby="payout-entries" className="min-w-0">
          <CardHead id="payout-entries" title="Transactions" />
          {(data.entries ?? []).length === 0 ? (
            <p className="text-ink2 px-4 pb-4 text-sm">No transactions</p>
          ) : (
            <div className="overflow-x-auto pb-2" {...scrolls("Transactions")}>
              <table className="dp-table w-full text-sm">
                <thead>
                  <tr>
                    <th scope="col">Type</th>
                    <th scope="col">Order</th>
                    <th scope="col">Date</th>
                    <th scope="col" className={num}>
                      Amount
                    </th>
                    <th scope="col" className={num}>
                      Fee
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.entries?.map((entry) => (
                    <tr key={entry.id}>
                      <td>{entry.kind ? entryKind[entry.kind] : "Other"}</td>
                      <td>
                        {entry.orderId ? (
                          <Link
                            href={adminHref(
                              `/orders/${entry.orderId}`,
                              locationId,
                            )}
                            className="underline underline-offset-[3px]"
                          >
                            <Mono>{entry.orderNumber ?? "Order"}</Mono>
                          </Link>
                        ) : (
                          <span className="text-mut">None</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap">
                        {formatDate(entry.at, location?.timeZone)}
                      </td>
                      <td className={num}>{money(entry.amount)}</td>
                      <td className={num}>{money(entry.fee)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </PageMain>
  );
}
