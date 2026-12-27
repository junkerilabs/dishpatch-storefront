"use client";

import { useListOrderDisputes } from "@/api/generated/endpoints/dispute-controller/dispute-controller";
import type { DisputeResponse } from "@/api/generated/model";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { StripeLink } from "../payments/payments";
import {
  answerBy,
  disputeReason,
  disputeState,
  disputeWaits,
} from "../payments/payments-rules";

const day: Intl.DateTimeFormatOptions = { dateStyle: "medium" };

/**
 * The disputes a guest's bank opened against this order's payment. Nothing
 * is shown for an order without one, which is nearly every order.
 */
export function OrderDisputes({
  orderId,
  timeZone,
}: {
  orderId: string;
  /** The restaurant's, when the screen knows it; otherwise the device's. */
  timeZone?: string;
}) {
  const found = useListOrderDisputes(orderId, {
    query: { enabled: orderId !== "", retry: false },
  });
  const disputes = found.data?.data;
  if (found.isError)
    return (
      <ProblemNotice
        title="This order's disputes could not be loaded"
        error={found.error}
        onRetry={() => found.refetch()}
      />
    );
  if (!disputes?.length) return null;
  const waiting = disputes.filter(disputeWaits).length;

  return (
    <Card aria-labelledby="order-disputes" className="min-w-0">
      <CardHead
        id="order-disputes"
        title={disputes.length === 1 ? "Dispute" : "Disputes"}
      >
        {/* One dispute says so itself; the count is for several. */}
        {disputes.length > 1 && waiting > 0 ? (
          <Chip tone="bad">
            {waiting === 1
              ? "1 needs your answer"
              : `${waiting} need your answer`}
          </Chip>
        ) : null}
      </CardHead>
      <ul className="grid">
        {disputes.map((dispute) => (
          <li
            key={dispute.id}
            className="grid gap-2 border-t border-line px-4 py-3 first:border-t-0"
          >
            <Dispute dispute={dispute} timeZone={timeZone} />
          </li>
        ))}
      </ul>
      <p className="text-mut border-t border-line px-4 py-3 text-sm">
        A dispute is answered in Stripe, not here: that is where you send the
        receipt and what shows the order was made and handed over.
      </p>
    </Card>
  );
}

function Dispute({
  dispute,
  timeZone,
}: {
  dispute: DisputeResponse;
  timeZone: string | undefined;
}) {
  const state = disputeState(dispute);
  const due = answerBy(dispute, timeZone);
  const amount = formatMoney({
    amount: dispute.amount ?? "0",
    currency: dispute.currency ?? "USD",
  });
  const returned =
    dispute.feeReturned && !/^0*(\.0*)?$/.test(dispute.feeReturned)
      ? formatMoney({
          amount: dispute.feeReturned,
          currency: dispute.currency ?? "USD",
        })
      : undefined;
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="font-bold">The guest’s bank disputes {amount}</p>
        <Chip tone={state.tone}>{state.label}</Chip>
      </div>
      <dl className="text-ink2 grid gap-1 text-sm">
        <div>
          <dt className="sr-only">Reason</dt>
          <dd>{disputeReason(dispute.reason)}</dd>
        </div>
        {due ? (
          <div
            className={due.late ? "text-badtx font-bold" : "text-ink font-bold"}
          >
            <dt className="inline">Last day to answer: </dt>
            <dd className="inline">
              {due.day ? `${due.day} · ${due.left}` : due.left}
            </dd>
          </div>
        ) : null}
        <div>
          <dt className="inline">Opened: </dt>
          <dd className="inline">
            {formatDate(dispute.openedAt, timeZone, day)}
          </dd>
        </div>
        {dispute.closedAt ? (
          <div>
            <dt className="inline">Ended: </dt>
            <dd className="inline">
              {formatDate(dispute.closedAt, timeZone, day)}
            </dd>
          </div>
        ) : null}
        {returned ? (
          <div>
            <dt className="inline">Fee returned to you: </dt>
            <dd className="inline">{returned}</dd>
          </div>
        ) : null}
      </dl>
      {due ? (
        <p>
          <StripeLink button>Answer it in your Stripe Dashboard</StripeLink>
        </p>
      ) : null}
    </>
  );
}
