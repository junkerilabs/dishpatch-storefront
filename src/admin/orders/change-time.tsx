"use client";

import { useState } from "react";
import { etagOf, ifMatch } from "@/api/etag";
import {
  changeOrderTime,
  getOrder,
} from "@/api/generated/endpoints/order-controller/order-controller";
import { listOrderTimes } from "@/api/generated/endpoints/order-times-controller/order-times-controller";
import type { OrderResponse } from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Notice } from "@/components/admin/notice";
import { PickDayTime } from "@/components/pick-day-time";
import { askedFor } from "@/lib/asked-for";
import { useOpenDays } from "@/lib/open-days";
import { todayIn } from "@/storefront/reserve/reserve-rules";
import {
  canChangeTime,
  changedByOther,
  orderContact,
  timeRefusal,
} from "./order-rules";

/** The days and times the order can move to, on a calendar. */
function NewTime({
  order,
  timeZone,
  today,
  start,
  value,
  onPick,
}: {
  order: OrderResponse;
  timeZone: string | undefined;
  today: string;
  start: string;
  value: string;
  /** With nothing when another day is shown: its time is still to choose. */
  onPick: (time: string) => void;
}) {
  const [lastDate, setLastDate] = useState<string>();
  const open = useOpenDays({
    first: today,
    // The backend's first answer says how far ahead the days go.
    last: lastDate ?? (start > today ? start : today),
    start,
    read: async (date) => {
      const { data } = await listOrderTimes(order.locationId ?? "", {
        fulfillment: order.fulfillment ?? "PICKUP",
        date,
        ...(order.catering ? { catering: true } : {}),
      });
      setLastDate(data.lastDate);
      return data.times ?? [];
    },
  });
  return (
    <PickDayTime
      open={{
        ...open,
        pickDay: (day) => {
          open.pickDay(day);
          onPick("");
        },
      }}
      today={today}
      timeZone={timeZone}
      value={value || undefined}
      // The time the order has already cannot be chosen again.
      isNow={(time) =>
        Date.parse(time) === Date.parse(order.requestedTime ?? "")
      }
      dayTitle="Day"
      timeTitle="New time"
      onPick={onPick}
    />
  );
}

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
  const [time, setTime] = useState("");
  /** The day to start on, and a new one each time the times are asked anew. */
  const [from, setFrom] = useState({ start: "", turn: 0 });
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string>();
  const [failure, setFailure] = useState<unknown>();

  const dayOf = (instant: string | number | undefined) =>
    todayIn(timeZone, new Date(instant ?? now));
  const emailed = Boolean(orderContact(order)?.email);
  const words = (instant: string | undefined) =>
    askedFor(instant, timeZone, now);

  function ask() {
    setFrom(({ turn }) => ({
      start: dayOf(order.requestedTime),
      turn: turn + 1,
    }));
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
        setFrom(({ turn }) => ({ start: dayOf(time), turn: turn + 1 }));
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
          <div className="grid gap-3 *:min-w-0">
            {refused && (
              <Notice>
                <p>{refused}</p>
              </Notice>
            )}
            <NewTime
              key={from.turn}
              order={order}
              timeZone={timeZone}
              today={dayOf(now)}
              start={from.start}
              value={time}
              onPick={(next) => {
                setTime(next);
                setRefused(undefined);
              }}
            />
          </div>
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
