"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  cancelReservationByLink,
  getReservationByLink,
} from "@/api/generated/endpoints/guest-reservation-controller/guest-reservation-controller";
import type { GuestReservationResponse } from "@/api/generated/model";
import { phoneLabel } from "@/storefront/site/location-lines";
import { pages } from "@/storefront/site/pages";
import { orderLinkFrom } from "@/storefront/tracking/track-rules";
import { guestsLabel, reserveProblem, whenLabel } from "./reserve-rules";

const card =
  "mx-auto grid w-full max-w-[560px] gap-4 rounded-panel border border-line bg-card p-[clamp(20px,3cqi,30px)]";

/**
 * A booking, for the guest who holds its emailed link: what was booked, and
 * cancelling while the backend still allows it.
 */
export function Booking() {
  // Only a token of the backend's shape is sent on.
  const token = orderLinkFrom(useSearchParams().get("token"));
  const [booking, setBooking] = useState<GuestReservationResponse>();
  const [unread, setUnread] = useState<string>();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    if (!token) return;
    let current = true;
    getReservationByLink(token).then(
      ({ data }) => current && setBooking(data),
      (error) => current && setUnread(reserveProblem(error).text),
    );
    return () => {
      current = false;
    };
  }, [token]);

  if (!token || unread)
    return (
      <section className={card}>
        <h1 className="sf-h m-0 text-[32px]">Your booking</h1>
        <p role="alert" className="m-0">
          {unread ??
            "This link does not open a booking. Use the link in your confirmation email."}
        </p>
        {pages.reserve && (
          <Link
            href={pages.reserve}
            className="sf-btn sf-btn-o justify-self-start no-underline"
          >
            Book a table
          </Link>
        )}
      </section>
    );
  if (!booking)
    return (
      <p className="m-0 text-center text-quiet" aria-busy>
        Opening your booking…
      </p>
    );

  const cancelled = booking.status === "CANCELLED";
  const phone = booking.locationPhone;
  const call = phone ? (
    <>
      call {booking.locationName ?? "the restaurant"} on{" "}
      <a href={`tel:${phone}`} className="font-bold">
        {phoneLabel(phone)}
      </a>
    </>
  ) : (
    "call the restaurant"
  );

  async function cancel() {
    if (busy || !token) return;
    setBusy(true);
    setProblem(undefined);
    try {
      const { data } = await cancelReservationByLink(token);
      setBooking(data);
      setAsking(false);
    } catch (error) {
      setProblem(reserveProblem(error, phoneLabel(phone)).text);
      // It may have been cancelled or its time may have come meanwhile.
      await getReservationByLink(token).then(
        ({ data }) => setBooking(data),
        () => {},
      );
      setAsking(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="booking-title" className={card}>
      <div aria-live="polite">
        <h1 id="booking-title" className="sf-h m-0 text-[32px]">
          {cancelled ? "This booking is cancelled" : "Your table is booked"}
        </h1>
      </div>
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-5 gap-y-2">
        <dt className="text-quiet">When</dt>
        <dd className={`m-0 font-bold ${cancelled ? "line-through" : ""}`}>
          {whenLabel(booking.startsAt, booking.timeZone)}
        </dd>
        <dt className="text-quiet">Guests</dt>
        <dd className="m-0">{guestsLabel(booking.partySize)}</dd>
        <dt className="text-quiet">Where</dt>
        <dd className="m-0">{booking.locationName}</dd>
        <dt className="text-quiet">Name</dt>
        <dd className="m-0 [overflow-wrap:anywhere]">{booking.name}</dd>
        {booking.note && (
          <>
            <dt className="text-quiet">Note</dt>
            <dd className="m-0 [overflow-wrap:anywhere]">{booking.note}</dd>
          </>
        )}
      </dl>
      {problem && (
        <p role="alert" className="m-0 font-semibold">
          {problem}
        </p>
      )}
      {cancelled ? (
        <>
          <p className="m-0">The table has been released.</p>
          {pages.reserve && (
            <Link
              href={pages.reserve}
              className="sf-btn sf-btn-o justify-self-start no-underline"
            >
              Book another table
            </Link>
          )}
        </>
      ) : booking.cancellable ? (
        asking ? (
          <div className="grid gap-3 rounded-[calc(var(--sf-r)*0.5)] bg-band p-4">
            <p className="m-0 font-bold">Cancel this booking?</p>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                disabled={busy}
                className="sf-btn cursor-pointer border-0 bg-brand text-on-brand disabled:opacity-60"
                onClick={() => void cancel()}
              >
                {busy ? "Cancelling…" : "Yes, cancel it"}
              </button>
              <button
                type="button"
                className="min-h-[44px] cursor-pointer border-0 bg-transparent p-0 font-bold text-ink underline"
                onClick={() => setAsking(false)}
              >
                Keep my booking
              </button>
            </div>
          </div>
        ) : (
          <>
            <button
              type="button"
              className="sf-btn sf-btn-o cursor-pointer justify-self-start"
              onClick={() => setAsking(true)}
            >
              Cancel booking
            </button>
            <p className="m-0 text-[14px] text-quiet">
              To change the time or the number of guests, {call}.
            </p>
          </>
        )
      ) : (
        <p className="m-0">
          This booking can no longer be cancelled here. To change or cancel it,{" "}
          {call}.
        </p>
      )}
    </section>
  );
}
