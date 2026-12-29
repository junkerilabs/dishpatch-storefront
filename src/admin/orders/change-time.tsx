"use client";

import { useState } from "react";
import { etagOf, ifMatch } from "@/api/etag";
import {
  changeOrderTime,
  getOrder,
} from "@/api/generated/endpoints/order-controller/order-controller";
import { useListOrderTimes } from "@/api/generated/endpoints/order-times-controller/order-times-controller";
import type { OrderResponse } from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Field, Select } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { askedFor } from "@/lib/asked-for";
import { formatDate } from "@/lib/format";
import {
  dayLabel,
  daysBetween,
  todayIn,
} from "@/storefront/reserve/reserve-rules";
import {
  canChangeTime,
  changedByOther,
  orderContact,
  timeRefusal,
} from "./order-rules";

/** The furthest ahead a location can take an order: a year, for catering. */
const mostDays = 366;

/**
 * Moves an order for a set time to another one. The days and times are the
 * ones the backend offers for a new order, as at the guest's checkout.
 */
export function ChangeTime({
  order,
  timeZone,
  now,
  ticketPrinted,
  onDone,
}: {
  order: OrderResponse;
  /** The restaurant's own clock, which every time here is on. */
  timeZone: string | undefined;
  now: number;
  /** A kitchen ticket with the time it has now is already on paper. */
  ticketPrinted: boolean;
  /** Says how it ended, and reads the order again. */
  onDone: (note: string) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string>();
  const [failure, setFailure] = useState<unknown>();

  const today = todayIn(timeZone, new Date(now));
  const offered = useListOrderTimes(
    order.locationId ?? "",
    {
      fulfillment: order.fulfillment ?? "PICKUP",
      date: day,
      ...(order.catering ? { catering: true } : {}),
    },
    {
      query: {
        enabled: open && day !== "",
        // The last day stays known while another day's times load.
        placeholderData: (before) => before,
      },
    },
  );
  const loading = offered.isPending || offered.isPlaceholderData;
  const times = loading ? [] : (offered.data?.data.times ?? []);
  const days = [
    ...new Set([
      day,
      ...daysBetween(today, offered.data?.data.lastDate, mostDays),
    ]),
  ].sort();
  const emailed = Boolean(orderContact(order)?.email);
  const words = (instant: string | undefined) =>
    askedFor(instant, timeZone, now);

  const clock = (instant: string) =>
    formatDate(instant, timeZone, { hour: "numeric", minute: "2-digit" });
  /** The time the order has already, which cannot be chosen again. */
  const isNow = (instant: string) =>
    Date.parse(instant) === Date.parse(order.requestedTime ?? "");

  function ask() {
    // Starts on the day the order is for, or today when that has passed.
    const its = todayIn(timeZone, new Date(order.requestedTime ?? now));
    const passed = its < today;
    setDay(passed ? today : its);
    setTime("");
    setRefused(undefined);
    setFailure(undefined);
    setOpen(true);
  }

  async function finish(note: string) {
    await onDone(note);
    setOpen(false);
  }

  async function save() {
    if (!order.id || !time || busy) return;
    setBusy(true);
    setRefused(undefined);
    setFailure(undefined);
    try {
      // The version the change must carry. It also shows whether someone
      // else changed the order since this page read it.
      const fresh = await getOrder(order.id);
      if (
        fresh.data.status !== order.status ||
        fresh.data.requestedTime !== order.requestedTime
      )
        return await finish(changedByOther);
      await changeOrderTime(
        order.id,
        { requestedTime: time },
        ifMatch(etagOf(fresh)),
      );
      await finish(
        [
          `This order is now for ${words(time)}.`,
          emailed && "The customer gets an email.",
          ticketPrinted &&
            "The printed kitchen ticket shows the old time: print it again.",
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch (error) {
      const refusal = timeRefusal(error);
      if (refusal?.final) await finish(refusal.text);
      else if (refusal) {
        setRefused(refusal.text);
        setTime("");
        void offered.refetch();
      } else setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {canChangeTime(order) && (
        <Button small onClick={ask}>
          Change time
        </Button>
      )}
      <ConfirmDialog
        open={open}
        title={`Change the time of order #${order.orderNumber}`}
        action="Change time"
        busyAction="Changing…"
        variant="dark"
        busy={busy}
        disabled={!time}
        error={failure}
        onClose={() => setOpen(false)}
        onConfirm={() => void save()}
        fields={
          offered.isError ? (
            <ProblemNotice
              title="The times could not be loaded"
              error={offered.error}
              onRetry={() => void offered.refetch()}
            />
          ) : (
            <div className="grid grid-cols-2 items-start gap-3">
              {refused && (
                <Notice className="col-span-2">
                  <p>{refused}</p>
                </Notice>
              )}
              <Field label="Day">
                {(props) => (
                  <Select
                    {...props}
                    value={day}
                    onChange={(event) => {
                      setDay(event.target.value);
                      setTime("");
                      setRefused(undefined);
                    }}
                  >
                    {days.map((one) => (
                      <option key={one} value={one}>
                        {dayLabel(one, today)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="New time">
                {(props) => (
                  <Select
                    {...props}
                    value={time}
                    disabled={times.length === 0}
                    onChange={(event) => {
                      setTime(event.target.value);
                      setRefused(undefined);
                    }}
                  >
                    <option value="">
                      {loading
                        ? "Loading times…"
                        : times.length > 0
                          ? "Choose a time"
                          : "No times"}
                    </option>
                    {times.map((one) => (
                      <option key={one} value={one} disabled={isNow(one)}>
                        {`${clock(one)}${isNow(one) ? " (now)" : ""}`}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <p
                role="status"
                className="text-mut col-span-2 text-[13px] empty:hidden"
              >
                {!loading && times.length === 0
                  ? "No times are open that day. Try another day."
                  : null}
              </p>
            </div>
          )
        }
      >
        <p>
          It is for <b>{words(order.requestedTime)}</b> now.
        </p>
        <p>
          {emailed
            ? "The customer gets an email with the new time."
            : "There is no email address on this order, so tell the customer yourself."}
        </p>
        <p>
          A kitchen ticket that has already printed keeps the old time. Print it
          again from this page.
        </p>
      </ConfirmDialog>
    </>
  );
}
