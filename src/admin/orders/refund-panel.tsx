"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  getListOrderRefundsQueryKey,
  quoteOrderRefund,
  requestOrderRefund,
  useListOrderRefunds,
} from "@/api/generated/endpoints/refund-controller/refund-controller";
import type {
  OrderResponse,
  QuoteResponse,
  RefundBody,
} from "@/api/generated/model";
import { ApiProblem, NotSent } from "@/api/http";
import { useSession } from "@/api/session";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { Field, Input, Select } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { Segmented } from "@/components/admin/segmented";
import { formatDate } from "@/lib/format";
import { paidWhere } from "@/lib/how-paid";
import { formatMoney } from "@/lib/money";
import {
  doubtExpired,
  doubtSettleMs,
  provesNotMade,
  type RefundInDoubt,
  type RefundKind,
  readDoubt,
  readOthersDoubt,
  reasonText,
  refundable,
  refundBody,
  refundKindWords,
  refundProblem,
  refundReasons,
  refundStatus,
  saveDoubt,
  unitsLeft,
} from "./refund-rules";

/** The quote waits for the person to stop choosing. */
export const quoteSettleMs = 350;
const charged = (amount: string | undefined) =>
  amount !== undefined && !/^-?0*(\.0*)?$/.test(amount);

type Quote =
  | { status: "none" }
  | { status: "asking" }
  | { status: "quoted"; body: string; quote: QuoteResponse }
  | { status: "refused"; error: unknown };

/** What the backend would give back for exactly this request. */
function useRefundQuote(orderId: string, body: RefundBody | undefined) {
  const [quote, setQuote] = useState<Quote>({ status: "none" });
  const sent = body ? JSON.stringify(body) : undefined;
  useEffect(() => {
    if (!sent) {
      setQuote({ status: "none" });
      return;
    }
    let live = true;
    setQuote({ status: "asking" });
    const wait = setTimeout(async () => {
      try {
        const answer = await quoteOrderRefund(orderId, JSON.parse(sent));
        if (live)
          setQuote({ status: "quoted", body: sent, quote: answer.data });
      } catch (error) {
        if (live) setQuote({ status: "refused", error });
      }
    }, quoteSettleMs);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [orderId, sent]);
  return quote;
}

/**
 * An order's refunds, and the form to make one: the whole order, chosen
 * items or another amount. The amount is always the backend's quote.
 */
export function RefundPanel({
  order,
  timeZone,
  onRefunded,
}: {
  order: OrderResponse;
  /**
   * The restaurant's time zone, for when each refund was asked for. Null
   * while it is not known yet: no time is shown then, rather than a wrong one.
   */
  timeZone?: string | null;
  /** The order's own numbers have changed: read it again. */
  onRefunded: () => void;
}) {
  const orderId = order.id ?? "";
  const can = refundable(order);
  const list = useListOrderRefunds(orderId, {
    query: {
      enabled:
        orderId !== "" &&
        can !== "cash" &&
        can !== "elsewhere" &&
        can !== "unpaid",
      // A pending refund is settled by the bank a little later.
      refetchInterval: (query) =>
        query.state.data?.data.refunds?.some(
          (refund) => refund.status === "PENDING",
        )
          ? 5000
          : false,
      retry: false,
    },
  });
  const queries = useQueryClient();
  const summary = list.data?.data;
  const currency = summary?.currency ?? order.totals?.currency;
  const money = (amount: string | undefined) =>
    formatMoney({ amount, currency });

  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<RefundKind>("FULL");
  const [units, setUnits] = useState<Record<string, number>>({});
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState<string>(refundReasons[0]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [done, setDone] = useState<string>();
  const sending = useRef(false);
  const session = useSession();
  const me = session.status === "signedIn" ? session.profile.id : undefined;
  // This person's refund sent with no answer back. While there is one, no
  // other refund can be made here: it can only be sent again as it was.
  const [doubt, setDoubt] = useState<RefundInDoubt>();
  // Someone else's, left on this tab. It is not this person's to send
  // again, and it holds up theirs until they have checked the list.
  const [other, setOther] = useState<RefundInDoubt>();
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    setDoubt(me ? readDoubt(orderId, me) : undefined);
    setOther(me ? readOthersDoubt(orderId, me) : undefined);
    setChecked(false);
  }, [orderId, me]);
  const held = other !== undefined && !checked;
  // The try that the list of refunds was last read again after, from the
  // start, and whether the backend has had time to finish with it.
  const [checkedFor, setCheckedFor] = useState<number>();
  const [settled, setSettled] = useState(false);
  // The wait is for the record that is holding things up right now.
  const doubtAt = (held ? other : doubt)?.at;
  // Too old to send again safely. It is still in doubt.
  const tooOld = doubt !== undefined && doubtExpired(doubt);
  const { refetch } = list;
  useEffect(() => {
    setSettled(false);
    if (doubtAt === undefined) return;
    let live = true;
    const wait = Math.max(0, doubtAt + doubtSettleMs - Date.now());
    const timer = setTimeout(async () => {
      // A read already on its way may have begun before the try ended.
      const fresh = await refetch({ cancelRefetch: true });
      if (!live || !fresh.isSuccess) return;
      setCheckedFor(doubtAt);
      setSettled(true);
    }, wait);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [doubtAt, refetch]);

  const body = open ? refundBody({ kind, units, amount }) : undefined;
  const quote = useRefundQuote(orderId, body);
  const quoted =
    quote.status === "quoted" && body && quote.body === JSON.stringify(body)
      ? quote.quote
      : undefined;
  const lines = (order.lines ?? []).filter((line) => line.lineId);
  const nothingLeft =
    order.payment === "REFUNDED" ||
    (summary !== undefined && !charged(summary.remaining));

  function close() {
    setOpen(false);
    setUnits({});
    setAmount("");
    setNote("");
    setFailure(undefined);
  }

  async function send() {
    // A second tap while the first is on its way does nothing.
    if (sending.current) return;
    // Nothing is sent while someone else's refund in doubt is unchecked.
    if (!me || held) return;
    // Its key is too old to count on: it is never sent again.
    if (doubt && doubtExpired(doubt)) return;
    const attempt: RefundInDoubt | undefined = doubt
      ? { ...doubt, at: Date.now() }
      : body && quoted
        ? {
            request: { ...body, reason: reasonText(reason, note) },
            key: crypto.randomUUID(),
            sum: money(quoted.amount),
            firstSentAt: Date.now(),
            at: Date.now(),
            by: me,
          }
        : undefined;
    if (!attempt) return;
    // Written down before it is sent, so a page closed mid-way still has it.
    saveDoubt(orderId, me, attempt);
    sending.current = true;
    let answered = false;
    setBusy(true);
    setFailure(undefined);
    setDone(undefined);
    const settle = () => {
      saveDoubt(orderId, me, undefined);
      setDoubt(undefined);
    };
    try {
      const answer = await requestOrderRefund(orderId, attempt.request, {
        "Idempotency-Key": attempt.key,
      });
      answered = true;
      settle();
      const sum = formatMoney({
        amount: answer.data.amount,
        currency: answer.data.currency ?? currency,
      });
      setDone(
        answer.data.status === "FAILED"
          ? `Refund of ${sum} failed${answer.data.failureReason ? `: ${answer.data.failureReason}` : "."}`
          : answer.data.status === "SUCCEEDED"
            ? `${sum} refunded to the guest’s card.`
            : `Refund of ${sum} sent. It’s pending until confirmed.`,
      );
      close();
    } catch (error) {
      // Only the backend's own refund rules saying no ends the request.
      // Anything else leaves the refund in doubt, held exactly as sent.
      // An operator closed the code and reason question (DS-106): this try
      // was never sent, so what is held goes back to what it was. A refund
      // already in doubt stays in doubt, under its own key.
      if (error instanceof NotSent) saveDoubt(orderId, me, doubt);
      else if (provesNotMade(error)) settle();
      else {
        const kept = { ...attempt, at: Date.now() };
        saveDoubt(orderId, me, kept);
        setDoubt(kept);
        close();
      }
      setFailure(error);
    } finally {
      // After an answer nothing more is sent until the form is opened again:
      // the second tap of a double tap can come before the button is gone, and
      // would ask for another refund.
      sending.current = answered;
      setBusy(false);
      void queries.invalidateQueries({
        queryKey: getListOrderRefundsQueryKey(orderId),
      });
      onRefunded();
    }
  }

  /** The list was read afresh after the last try, and time has passed. */
  const listIsNewer = settled && checkedFor === doubtAt;
  function discardDoubt() {
    if (me) saveDoubt(orderId, me, undefined);
    setDoubt(undefined);
    setFailure(undefined);
    close();
  }

  if (can === "unpaid" || can === "unknown") return null;

  const refunds = summary?.refunds ?? [];
  const needsOwner = quoted?.needsOwner === true;
  const shares: [string, string | undefined][] = quoted
    ? [
        [kind === "ITEMS" ? "Items" : "Food and drink", quoted.itemValue],
        ["Discount", quoted.discountShare],
        ["Tax", quoted.taxShare],
        ["Fees", quoted.feeShare],
        ["Credit card surcharge", quoted.creditCardSurchargeShare],
      ]
    : [];

  return (
    <Card
      aria-labelledby="order-refunds"
      className={open ? "border-ink border-2" : undefined}
    >
      <CardHead id="order-refunds" title={open ? "Refund" : "Refunds"}>
        {open ? <Chip tone="warn">Not sent</Chip> : null}
      </CardHead>
      <div className="grid gap-3 px-4 pb-4 text-sm">
        {can === "cash" ? (
          <p>
            {order.payment === "CASH_DUE"
              ? "No cash recorded yet. Nothing to refund."
              : "Paid in cash. Refund the cash manually and record it in your till."}
          </p>
        ) : can === "elsewhere" ? (
          <p>Paid {paidWhere(order.channel)}. Refund it there.</p>
        ) : (
          <>
            {done ? (
              <Notice tone="info">
                <p>{done}</p>
              </Notice>
            ) : null}
            {list.isError ? (
              <Notice tone="warn">
                <p>Past refunds could not be loaded.</p>
              </Notice>
            ) : null}
            {summary ? (
              <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
                <dt className="text-mut">
                  {can === "parts"
                    ? "Split payment"
                    : can === "till"
                      ? "Paid in cash at the till"
                      : "Paid by card"}
                </dt>
                <dd>{money(summary.total)}</dd>
                {charged(summary.refunded) && (
                  <div className="contents">
                    <dt className="text-mut">Refunded</dt>
                    <dd>{money(summary.refunded)}</dd>
                  </div>
                )}
                {charged(summary.pending) && (
                  <div className="contents">
                    <dt className="text-mut">Pending refunds</dt>
                    <dd>{money(summary.pending)}</dd>
                  </div>
                )}
                <dt className="font-bold">Available to refund</dt>
                <dd className="font-bold">{money(summary.remaining)}</dd>
              </dl>
            ) : null}

            {refunds.length > 0 ? (
              <ul
                aria-label="Past refunds"
                className="border-line grid gap-2.5 border-t pt-3"
              >
                {refunds.map((refund) => {
                  const status = refundStatus(refund);
                  return (
                    <li key={refund.id} className="grid gap-0.5">
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <b>
                          {formatMoney({
                            amount: refund.amount,
                            currency: refund.currency ?? currency,
                          })}
                        </b>
                        <Chip tone={status.tone}>{status.words}</Chip>
                      </span>
                      <span className="text-mut text-[13px]">
                        {refundKindWords(refund)}
                        {timeZone === null
                          ? ""
                          : ` · ${formatDate(refund.requestedAt, timeZone)}`}
                        {refund.source === "STRIPE_DASHBOARD"
                          ? " · issued in Stripe"
                          : ""}
                      </span>
                      {refund.reason ? (
                        <span className="text-[13px]">
                          Reason: {refund.reason}
                        </span>
                      ) : null}
                      {refund.status === "FAILED" ? (
                        <span className="text-badtx text-[13px] font-semibold">
                          {refund.failureReason
                            ? `Failed: ${refund.failureReason}`
                            : "The guest wasn’t refunded."}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : summary ? (
              <p className="text-mut">No refunds yet.</p>
            ) : null}

            {held ? (
              <Notice tone="warn" title="Check past refunds first">
                <p>
                  Someone else sent a refund of {other?.sum}, and it may or may
                  not have gone through. Check the list above before you refund
                  again.
                  {listIsNewer ? "" : " It updates in a minute."}
                </p>
                {listIsNewer ? (
                  <Button
                    small
                    className="mt-2"
                    onClick={() => setChecked(true)}
                  >
                    Continue
                  </Button>
                ) : null}
              </Notice>
            ) : doubt ? (
              <Notice tone="warn" title="Refund may not have gone through">
                <p>
                  The refund of {doubt.sum} was sent, but there was no response.{" "}
                  {tooOld
                    ? "It’s over a day old and can’t be sent again safely. Look for it in the list above."
                    : "Send it again. The guest won’t be refunded twice."}
                </p>
                <p className="mt-1">
                  You can’t issue another refund until this one is complete.
                  {listIsNewer
                    ? " Dismiss it if it’s in the list above or no longer needed."
                    : " You can dismiss it in a minute."}
                </p>
                {failure && !provesNotMade(failure) ? (
                  <p className="mt-1 font-semibold">
                    Last try: {refundProblem(failure)}
                  </p>
                ) : null}
                <div className="mt-2 flex flex-wrap gap-2">
                  {tooOld ? null : (
                    <Button small variant="dark" busy={busy} onClick={send}>
                      Send again
                    </Button>
                  )}
                  {listIsNewer ? (
                    <Button small disabled={busy} onClick={discardDoubt}>
                      Dismiss
                    </Button>
                  ) : null}
                </div>
              </Notice>
            ) : nothingLeft ? (
              <p className="text-mut">Fully refunded</p>
            ) : can === "till" ? (
              <p>A manager or owner must refund the cash at the till.</p>
            ) : can === "parts" ? (
              <p>A manager or owner must refund each payment at the till.</p>
            ) : !open ? (
              <div>
                <Button
                  onClick={() => {
                    setDone(undefined);
                    sending.current = false;
                    setOpen(true);
                  }}
                >
                  Refund order
                </Button>
              </div>
            ) : (
              <form
                aria-label="Refund"
                className="border-line grid gap-3 border-t pt-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send();
                }}
              >
                <Segmented
                  label="Refund amount"
                  className="flex [&>button]:min-w-0 [&>button]:flex-1 [&>button]:px-1.5 [&>button]:whitespace-normal"
                  value={kind}
                  onChange={(next) => {
                    setKind(next);
                    setFailure(undefined);
                  }}
                  options={[
                    {
                      value: "FULL",
                      label: charged(summary?.refunded)
                        ? "Remaining amount"
                        : "Full order",
                    },
                    {
                      value: "ITEMS",
                      label: "Items",
                      disabled: lines.every((line) => unitsLeft(line) === 0),
                    },
                    { value: "AMOUNT", label: "Custom amount" },
                  ]}
                />

                {kind === "ITEMS" ? (
                  <ul className="border-line m-0 list-none border-b p-0">
                    {lines.map((line) => {
                      const id = line.lineId ?? "";
                      const left = unitsLeft(line);
                      const picked = units[id] ?? 0;
                      return (
                        <li
                          key={id}
                          className="border-line flex flex-wrap items-center gap-x-3 border-t"
                        >
                          <label
                            className={`flex min-h-12 min-w-0 flex-1 items-center gap-3 ${left === 0 ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
                          >
                            <input
                              type="checkbox"
                              className="accent-ink size-5 flex-none"
                              disabled={left === 0}
                              checked={picked > 0}
                              onChange={(event) =>
                                setUnits({
                                  ...units,
                                  [id]: event.target.checked ? left : 0,
                                })
                              }
                            />
                            <span className="min-w-0 flex-1">
                              {line.quantity} × {line.itemName}
                              {(line.refundedQuantity ?? 0) > 0 ? (
                                <span className="text-mut block text-[13px]">
                                  {left === 0
                                    ? "Refunded"
                                    : `${line.refundedQuantity} refunded, ${left} left`}
                                </span>
                              ) : null}
                            </span>
                            <span>{money(line.lineTotal)}</span>
                          </label>
                          {picked > 0 && left > 1 ? (
                            <label
                              htmlFor={`refund-units-${id}`}
                              className="flex items-center gap-2 pb-2 text-[13px] font-bold"
                            >
                              Quantity
                              <span className="sr-only">
                                {" "}
                                of {line.itemName}
                              </span>
                              <Select
                                id={`refund-units-${id}`}
                                className="w-auto"
                                value={picked}
                                onChange={(event) =>
                                  setUnits({
                                    ...units,
                                    [id]: Number(event.target.value),
                                  })
                                }
                              >
                                {Array.from({ length: left }, (_, index) => (
                                  // biome-ignore lint/suspicious/noArrayIndexKey: the options are the numbers themselves
                                  <option key={index} value={index + 1}>
                                    {index + 1}
                                  </option>
                                ))}
                              </Select>
                            </label>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}

                {kind === "AMOUNT" ? (
                  <Field
                    label={`Amount${currency ? ` (${currency})` : ""}`}
                    hint={
                      summary ? `Up to ${money(summary.remaining)}` : undefined
                    }
                    error={
                      amount.trim() !== "" && !body
                        ? "Enter an amount above 0, such as 5.00."
                        : undefined
                    }
                  >
                    {(props) => (
                      <Input
                        {...props}
                        inputMode="decimal"
                        autoComplete="off"
                        value={amount}
                        onChange={(event) => setAmount(event.target.value)}
                      />
                    )}
                  </Field>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Reason">
                    {(props) => (
                      <Select
                        {...props}
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                      >
                        {refundReasons.map((one) => (
                          <option key={one}>{one}</option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  <Field label="Internal note (optional)">
                    {(props) => (
                      <Input
                        {...props}
                        maxLength={300}
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                      />
                    )}
                  </Field>
                </div>

                <div role="status" aria-busy={quote.status === "asking"}>
                  {quoted ? (
                    <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
                      {shares.map(
                        ([name, share]) =>
                          charged(share) && (
                            <div key={name} className="contents">
                              <dt className="text-mut">{name}</dt>
                              <dd>
                                {name === "Discount" && !share?.startsWith("-")
                                  ? "−"
                                  : ""}
                                {money(share)}
                              </dd>
                            </div>
                          ),
                      )}
                      <dt className="font-bold">Refund to guest’s card</dt>
                      <dd className="font-bold" data-testid="refund-amount">
                        {money(quoted.amount)}
                      </dd>
                    </dl>
                  ) : quote.status === "refused" ? (
                    <p className="text-badtx font-semibold">
                      {refundProblem(quote.error)}
                    </p>
                  ) : quote.status === "asking" ? (
                    <p className="text-mut">Calculating…</p>
                  ) : (
                    <p className="text-mut">
                      {kind === "ITEMS"
                        ? "Choose items to refund."
                        : "Enter an amount to refund."}
                    </p>
                  )}
                </div>
                {quoted ? (
                  <p className="text-mut">
                    {quoted.paidBackInFull ? "Full refund" : "Partial refund"}
                  </p>
                ) : null}
                {needsOwner ? (
                  <Notice
                    tone="warn"
                    title="Only an owner can issue this refund"
                  >
                    <p>
                      It’s over the manager limit. Ask an owner or refund a
                      smaller amount.
                    </p>
                  </Notice>
                ) : null}
                {failure && provesNotMade(failure) ? (
                  <Notice
                    title="Refund not issued"
                    requestId={
                      failure instanceof ApiProblem
                        ? failure.requestId
                        : undefined
                    }
                  >
                    <p>{refundProblem(failure)}</p>
                  </Notice>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="submit"
                    variant="dark"
                    busy={busy}
                    disabled={!quoted || needsOwner}
                  >
                    {quoted ? `Refund ${money(quoted.amount)}` : "Refund"}
                  </Button>
                  <Button variant="ghost" disabled={busy} onClick={close}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
