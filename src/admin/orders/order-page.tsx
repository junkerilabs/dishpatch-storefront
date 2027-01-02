"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { etagOf, ifMatch } from "@/api/etag";
import {
  changeOrderStatus,
  getOrder,
  useGetOrder,
} from "@/api/generated/endpoints/order-controller/order-controller";
import {
  reprintOrder,
  useListOrderPrintJobs,
} from "@/api/generated/endpoints/print-job-controller/print-job-controller";
import { useListLocations } from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import type {
  OrderStatusRequestStatus,
  OrderSummaryResponse,
  ReprintRequestDocument,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { useSession } from "@/api/session";
import { Button, linkClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { DetailList } from "@/components/admin/detail-list";
import { Field, Textarea } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { askedFor } from "@/lib/asked-for";
import { DiscountRows } from "@/lib/discount-rows";
import { formatDate } from "@/lib/format";
import { lineOff } from "@/lib/line-off";
import { formatMoney } from "@/lib/money";
import { listHref } from "../list-params";
import { useScreenLocation } from "../locations";
import { atLeast } from "../permissions";
import { useListParams } from "../use-list-params";
import { ChangeTime } from "./change-time";
import { OrderDisputes } from "./order-disputes";
import {
  cancelMoneyWords,
  cannotCancelWords,
  changedByOther,
  fulfillmentWords,
  historyWords,
  holdsCardPayment,
  isDeleted,
  isFinished,
  isUnpaid,
  NO_NAME,
  nextStep,
  orderContact,
  paymentWords,
  placedWords,
  printDocumentWords,
  printOutcomeWords,
  sourceWords,
  stageOf,
  stageTones,
  statusWords,
  tenderName,
  tillMoneyFirst,
} from "./order-rules";
import { pastFilters } from "./past-rules";
import { RefundPanel } from "./refund-panel";
import { useNow } from "./use-open-orders";

const refreshEveryMs = 10_000;
/** A part of the price that is there and is not zero. */
const charged = (amount: string | undefined) =>
  amount !== undefined && !/^-?0*(\.0*)?$/.test(amount);
const idShape =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Everything about one order, and what staff can do with it. */
export function OrderPage() {
  const asked = useParams<{ id: string }>().id;
  // Only a real order id reaches the API's path.
  const id = idShape.test(asked) ? asked : "";
  const { params } = useListParams({ filters: pastFilters });
  const back = listHref("/admin/orders", params);
  const session = useSession();
  const me = session.status === "signedIn" ? session.profile.id : undefined;
  // Refunds are a manager's or an owner's to make, and so is cancelling an
  // order that is paid by card.
  const manager =
    session.status === "signedIn" && atLeast(session.profile, "MANAGER");

  const found = useGetOrder(id, {
    query: {
      enabled: id !== "",
      refetchInterval: (query) =>
        isFinished(query.state.data?.data.status) ? false : refreshEveryMs,
      retry: false,
    },
  });
  const order = found.data?.data;
  const locationId = order?.locationId ?? "";
  // Every time on this page is the restaurant's own clock, whatever the
  // device is set to. Until the location's zone is known, no time is shown.
  const places = useListLocations({ size: 50 });
  const timeZone = places.data?.data.content?.find(
    (place) => place.id === locationId,
  )?.timeZone;
  const when = (instant: string | undefined) =>
    places.isPending ? "" : formatDate(instant, timeZone);
  // A print asked for here comes out some seconds later, and is on record only
  // then. Until it is, or for a minute, the page keeps asking.
  const [reprint, setReprint] = useState<{ after?: string; until: number }>();
  const prints = useListOrderPrintJobs(
    locationId,
    id,
    { size: 10, sort: ["createdAt,desc"] },
    {
      query: {
        enabled: locationId !== "" && id !== "",
        retry: false,
        refetchInterval: (query) => {
          if (!reprint || Date.now() > reprint.until) return false;
          const last = query.state.data?.data.content?.[0];
          return last?.id === reprint.after || !last?.outcome ? 2_000 : false;
        },
      },
    },
  );
  const queries = useQueryClient();
  const { locations } = useScreenLocation();
  const now = useNow();

  const [busy, setBusy] = useState<string>();
  const [failure, setFailure] = useState<unknown>();
  const [note, setNote] = useState<string>();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [cancelFailure, setCancelFailure] = useState<unknown>();

  /** Moves the order on, with the version just read, so nothing is overwritten. */
  async function move(to: OrderStatusRequestStatus, why?: string) {
    if (!order?.id || busy) return false;
    setBusy(to);
    setFailure(undefined);
    setNote(undefined);
    try {
      const fresh = await getOrder(order.id);
      if (fresh.data.status !== order.status) {
        setNote(
          `Someone else changed this order a moment ago: it is now ${statusWords(fresh.data.status).toLowerCase()}. Nothing was changed.`,
        );
        return false;
      }
      await changeOrderStatus(
        order.id,
        { status: to, ...(why ? { reason: why } : {}) },
        ifMatch(etagOf(fresh)),
      );
      return true;
    } catch (error) {
      const beaten =
        error instanceof ApiProblem &&
        (error.status === 412 ||
          error.status === 409 ||
          error.code === "ORDER_STATUS_NOT_ALLOWED");
      if (beaten) setNote(changedByOther);
      else if (to === "CANCELLED") setCancelFailure(error);
      else setFailure(error);
      return beaten && to === "CANCELLED";
    } finally {
      await found.refetch();
      setBusy(undefined);
    }
  }

  async function printAgain(document: ReprintRequestDocument) {
    if (!order?.id || !locationId || busy) return;
    setBusy(document);
    setFailure(undefined);
    try {
      await reprintOrder(locationId, order.id, { document });
      setReprint({
        after: prints.data?.data.content?.[0]?.id,
        until: Date.now() + 60_000,
      });
    } catch (error) {
      setFailure(error);
    } finally {
      await queries.invalidateQueries({ queryKey: prints.queryKey });
      setBusy(undefined);
    }
  }

  if (!id || (found.isError && !order)) {
    const missing =
      !id || (found.error instanceof ApiProblem && found.error.status === 404);
    return (
      <PageMain>
        <PageHeader title="Order" />
        {missing ? (
          // An order at a location this person does not work at reads the same.
          <Notice tone="info" title="Order not found">
            <p>
              There is no such order, or it belongs to a location you do not
              work at.
            </p>
          </Notice>
        ) : (
          <ProblemNotice error={found.error} onRetry={() => found.refetch()} />
        )}
        <Link href={back} className={linkClass}>
          Back to orders
        </Link>
      </PageMain>
    );
  }
  if (!order)
    return (
      <PageMain>
        <PageHeader title="Order" />
        <p className="text-mut" aria-busy>
          Loading the order…
        </p>
      </PageMain>
    );

  const summary: OrderSummaryResponse = {
    ...(order as OrderSummaryResponse),
    currency: order.totals?.currency,
  };
  // Said in the order's own location's time, wherever it is read.
  const askedWords = askedFor(
    order.requestedTime,
    locations.find((one) => one.id === order.locationId)?.timeZone,
    now,
  );
  const stage = stageOf(summary);
  const next = nextStep(summary);
  const finished = isFinished(order.status);
  const totals = order.totals;
  const money = (amount: string | undefined) =>
    formatMoney({ amount, currency: totals?.currency });
  const rows: [string, string | undefined, boolean][] = [
    ["Subtotal", totals?.subtotal, true],
    ["Discount", totals?.discount, charged(totals?.discount)],
    ["Delivery fee", totals?.deliveryFee, charged(totals?.deliveryFee)],
    ["Restaurant fee", totals?.restaurantFee, charged(totals?.restaurantFee)],
    [
      `Service charge${order.serviceCharge?.percent ? ` ${Number(order.serviceCharge.percent)}%` : ""}`,
      totals?.serviceCharge,
      charged(totals?.serviceCharge),
    ],
    ["Service fee", totals?.serviceFee, charged(totals?.serviceFee)],
    [totals?.taxExemption ? "Tax exempt" : "Tax", totals?.tax, true],
    ["Tip", totals?.tip, charged(totals?.tip)],
    [
      "Credit card surcharge",
      totals?.creditCardSurcharge,
      charged(totals?.creditCardSurcharge),
    ],
  ];
  const address = order.deliveryAddress;
  const contact = orderContact(order);
  const jobs = prints.data?.data.content ?? [];
  const lastPrint = jobs[0];
  const ticketPrinted = jobs.some(
    (job) => job.document === "KITCHEN_TICKET" && job.outcome === "PRINTED",
  );

  return (
    <PageMain>
      <Link href={back} className={`${linkClass} justify-self-start text-sm`}>
        ← All orders
      </Link>
      <PageHeader
        title={`Order #${order.orderNumber}`}
        sub={[
          fulfillmentWords(summary),
          order.guests &&
            `${order.guests} ${order.guests === 1 ? "guest" : "guests"}`,
          sourceWords(order),
          `placed ${when(order.placedAt)}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      >
        <Chip tone={stage ? stageTones[stage] : "plain"}>
          {statusWords(order.status)}
        </Chip>
      </PageHeader>

      {note && (
        <Notice tone="info">
          <p>{note}</p>
        </Notice>
      )}
      {askedWords && (
        <Notice tone="info" title="Scheduled order" quiet>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p>
              This order is for <b>{askedWords}</b>, not for now.
            </p>
            {!places.isPending && (
              <ChangeTime
                order={order}
                timeZone={timeZone}
                now={now}
                ticketPrinted={ticketPrinted}
                onDone={(words) => {
                  setFailure(undefined);
                  setNote(words);
                  return found.refetch();
                }}
              />
            )}
          </div>
        </Notice>
      )}
      {failure ? <ProblemNotice error={failure} /> : null}
      {found.isError && (
        <Notice tone="warn" title="Connection lost">
          <p>
            This is the order as it last was. It updates when the connection is
            back.
          </p>
        </Notice>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
        <div className="grid min-w-0 gap-4">
          {/* Managers and owners answer disputes; others are not told. */}
          {manager && <OrderDisputes orderId={id} timeZone={timeZone} />}

          <Card aria-labelledby="order-next">
            <CardHead id="order-next" title="Next step" />
            <div className="flex flex-wrap items-center gap-3 px-4 pb-4">
              {next ? (
                <Button
                  variant={stage === "new" ? "primary" : "dark"}
                  busy={busy === next.to}
                  disabled={busy !== undefined}
                  onClick={() => void move(next.to)}
                >
                  {next.label}
                </Button>
              ) : isUnpaid(summary) && !finished ? (
                <p className="text-mut text-sm">
                  Waiting for the card payment. It can only wait or be
                  cancelled.
                </p>
              ) : null}
              {finished ? (
                <p className="text-mut text-sm">{cannotCancelWords(order)}</p>
              ) : tillMoneyFirst(order) ? (
                <p className="text-mut text-sm">{tillMoneyFirst(order)}</p>
              ) : holdsCardPayment(order) && !manager ? (
                <p className="text-mut text-sm">
                  This order is paid by card, so only a manager or an owner can
                  cancel it.
                </p>
              ) : (
                <Button
                  variant="danger"
                  disabled={busy !== undefined}
                  onClick={() => {
                    setCancelFailure(undefined);
                    setCancelling(true);
                  }}
                >
                  Cancel order
                </Button>
              )}
            </div>
          </Card>

          <Card aria-labelledby="order-items">
            <CardHead id="order-items" title="Items" />
            <ul className="border-line mx-4 grid gap-2.5 border-y py-3 text-sm">
              {(order.lines ?? []).map((line) => {
                const off = lineOff(line, totals?.currency);
                return (
                  <li
                    key={line.lineId}
                    className="grid grid-cols-[1fr_auto] gap-x-3"
                  >
                    <span>
                      <b>{line.quantity} ×</b> {line.itemName}
                      {(line.refundedQuantity ?? 0) > 0 && (
                        <span className="text-mut">
                          {" "}
                          · {line.refundedQuantity} refunded
                        </span>
                      )}
                    </span>
                    <span>{money(line.lineTotal)}</span>
                    {off && (
                      <>
                        <span className="text-[13px] font-semibold">
                          {off.text}
                        </span>
                        <span className="text-[13px]">{off.amount}</span>
                      </>
                    )}
                    {(line.modifiers?.length ?? 0) > 0 && (
                      <span className="text-mut col-span-2 text-[13px]">
                        {line.modifiers
                          ?.map((choice) => choice.choiceName)
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    )}
                    {line.specialInstructions && (
                      <span className="text-warntx col-span-2 text-[13px] font-semibold">
                        Note: {line.specialInstructions}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            {order.specialInstructions && (
              <p className="text-warntx px-4 pt-3 text-sm font-semibold">
                Note: {order.specialInstructions}
              </p>
            )}
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 px-4 py-3.5 text-sm">
              {rows.map(([name, amount, show]) =>
                !show || amount === undefined ? null : name === "Discount" ? (
                  <DiscountRows
                    key={name}
                    totals={totals ?? {}}
                    labelClass="text-mut"
                  />
                ) : (
                  <div key={name} className="contents">
                    <dt className="text-mut">{name}</dt>
                    <dd>{money(amount)}</dd>
                  </div>
                ),
              )}
              {totals?.rewards?.map(({ kind, name, points, amount }) => (
                <div key={kind} className="contents">
                  <dt className="text-mut">
                    {kind === "COUPON"
                      ? `Coupon ${name}`
                      : [name, `${points} points`].filter(Boolean).join(", ")}
                  </dt>
                  <dd>{money(amount)} of the discount</dd>
                </div>
              ))}
              {totals?.taxExemption && (
                <div className="contents">
                  <dt className="text-mut">Exempt buyer</dt>
                  <dd>
                    {`${totals.taxExemption.name}, No. ${totals.taxExemption.number}`}
                  </dd>
                </div>
              )}
              <dt className="text-base font-bold">Total</dt>
              <dd className="text-base font-bold">{money(totals?.total)}</dd>
              {charged(totals?.refunded) && (
                <div className="contents">
                  <dt className="text-mut">Refunded</dt>
                  <dd>{money(totals?.refunded)}</dd>
                </div>
              )}
            </dl>
          </Card>

          {manager && (
            <RefundPanel
              order={order}
              timeZone={places.isPending ? null : timeZone}
              onRefunded={() => void found.refetch()}
            />
          )}

          <Card aria-labelledby="order-history">
            <CardHead
              id="order-history"
              title="History"
              sub="What changed, when, and who did it"
            />
            <ol className="grid gap-2.5 px-4 pb-4 text-sm">
              <li className="grid grid-cols-[1fr_auto] gap-x-3">
                <span>{placedWords(order)}</span>
                <span className="text-mut">{when(order.placedAt)}</span>
              </li>
              {(order.history ?? [])
                // The first entry is the placing itself, said above.
                .filter((entry) => entry.from || entry.to !== "PENDING")
                .map((entry, index) => (
                  <li
                    // biome-ignore lint/suspicious/noArrayIndexKey: history has no ids and only grows
                    key={index}
                    className="grid grid-cols-[1fr_auto] gap-x-3"
                  >
                    <span>
                      {entry.from
                        ? `${historyWords(entry.from)} → ${historyWords(entry.to)}`
                        : historyWords(entry.to)}
                      <span className="text-mut">
                        {" · "}
                        {entry.changedBy
                          ? entry.changedBy === me
                            ? "by you"
                            : "by a person"
                          : "by the system"}
                      </span>
                      {entry.reason && (
                        <span className="block text-[13px]">
                          Reason: {entry.reason}
                        </span>
                      )}
                    </span>
                    <span className="text-mut">{when(entry.changedAt)}</span>
                  </li>
                ))}
            </ol>
          </Card>
        </div>

        <div className="grid min-w-0 gap-4">
          <Card aria-labelledby="order-guest">
            <CardHead id="order-guest" title="Guest" />
            <DetailList
              rows={
                contact
                  ? [
                      ["Name", contact.name || NO_NAME],
                      ...(order.label
                        ? ([["Called", order.label]] as [string, string][])
                        : []),
                      [
                        "Phone",
                        contact.phone ? (
                          <a
                            key="phone"
                            className={linkClass}
                            href={`tel:${contact.phone.replace(/[^+\d]/g, "")}`}
                          >
                            {contact.phone}
                          </a>
                        ) : order.customerId ? (
                          "None on their account"
                        ) : (
                          "None given"
                        ),
                      ],
                      [
                        "Email",
                        contact.email ? (
                          <a
                            key="email"
                            className={`${linkClass} [overflow-wrap:anywhere] whitespace-normal`}
                            href={`mailto:${contact.email}`}
                          >
                            {contact.email}
                          </a>
                        ) : (
                          "None given"
                        ),
                      ],
                      ...(order.customerId
                        ? ([["Account", "Signed in when ordering"]] as [
                            string,
                            string,
                          ][])
                        : []),
                    ]
                  : isDeleted(order)
                    ? [
                        [
                          "Account",
                          "This customer has deleted their account, so their name, phone and email are gone.",
                        ],
                      ]
                    : [
                        ["Name", NO_NAME],
                        ...(order.label
                          ? ([["Called", order.label]] as [string, string][])
                          : []),
                        ["Contact", "No name, phone or email was given."],
                      ]
              }
            />
          </Card>

          {address && (
            <Card aria-labelledby="order-address">
              <CardHead id="order-address" title="Delivery address" />
              <DetailList
                rows={[
                  [
                    "Address",
                    [
                      address.line1,
                      address.line2,
                      address.city,
                      [address.region, address.postalCode]
                        .filter(Boolean)
                        .join(" "),
                    ]
                      .filter(Boolean)
                      .join(", "),
                  ],
                  ...(address.instructions
                    ? ([["Instructions", address.instructions]] as [
                        string,
                        string,
                      ][])
                    : []),
                ]}
              />
            </Card>
          )}

          {/* As the delivery service wrote it, on one line. */}
          {!address && order.guestAddress && (
            <Card aria-labelledby="order-address">
              <CardHead id="order-address" title="Delivery address" />
              <DetailList rows={[["Address", order.guestAddress]]} />
            </Card>
          )}

          <Card aria-labelledby="order-payment">
            <CardHead id="order-payment" title="Payment" />
            <DetailList
              rows={[
                ["Status", paymentWords(summary) || "Other"],
                ["Total", money(totals?.total)],
                ...(order.tenders ?? []).map((entry): [string, string] => [
                  tenderName(entry, money),
                  `${entry.kind === "REFUND" ? "−" : ""}${money(entry.amount)}`,
                ]),
              ]}
            />
          </Card>

          <Card aria-labelledby="order-print">
            <CardHead id="order-print" title="Printing" />
            <div className="grid gap-3 px-4 pb-4 text-sm">
              {prints.isError ? (
                <p className="text-mut">
                  The print history could not be loaded.
                </p>
              ) : lastPrint ? (
                <p>
                  Last print: {printDocumentWords(lastPrint.document)},{" "}
                  {when(lastPrint.createdAt)}
                  {lastPrint.printerName ? `, ${lastPrint.printerName}` : ""}.{" "}
                  <Chip tone={printOutcomeWords(lastPrint.outcome).tone}>
                    {printOutcomeWords(lastPrint.outcome).words}
                  </Chip>
                </p>
              ) : prints.isSuccess ? (
                <p className="text-mut">Nothing was printed for this order.</p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  small
                  busy={busy === "KITCHEN_TICKET"}
                  disabled={busy !== undefined}
                  onClick={() => void printAgain("KITCHEN_TICKET")}
                >
                  Print ticket again
                </Button>
                <Button
                  small
                  busy={busy === "CUSTOMER_RECEIPT"}
                  disabled={busy !== undefined}
                  onClick={() => void printAgain("CUSTOMER_RECEIPT")}
                >
                  Print receipt again
                </Button>
              </div>
              {jobs.length > 1 && (
                <ul className="text-mut grid gap-1 text-[13px]">
                  {jobs.slice(1).map((job) => (
                    <li key={job.id}>
                      {printDocumentWords(job.document)}, {when(job.createdAt)}:{" "}
                      {printOutcomeWords(job.outcome).words}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={cancelling}
        title={`Cancel order #${order.orderNumber}?`}
        action="Cancel order"
        busyAction="Cancelling…"
        busy={busy === "CANCELLED"}
        disabled={reason.trim() === ""}
        error={cancelFailure}
        onClose={() => setCancelling(false)}
        onConfirm={async () => {
          if (await move("CANCELLED", reason.trim())) {
            setCancelling(false);
            setReason("");
          }
        }}
        fields={
          <Field label="Reason" hint="The guest and your team see this.">
            {(props) => (
              <Textarea
                {...props}
                rows={2}
                maxLength={200}
                required
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            )}
          </Field>
        }
      >
        <p>The kitchen stops, and the guest is told. This cannot be undone.</p>
        <p>{cancelMoneyWords(summary, money(totals?.total))}</p>
      </ConfirmDialog>
    </PageMain>
  );
}
