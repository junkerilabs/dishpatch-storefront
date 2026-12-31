"use client";

import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import Link from "next/link";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import {
  bookReservation,
  listReservationTimes,
} from "@/api/generated/endpoints/guest-reservation-controller/guest-reservation-controller";
import type {
  BookedReservationResponse,
  BookReservationRequest,
  OpenReservationTime,
} from "@/api/generated/model";
import { useCustomer } from "@/storefront/customer";
import { area, input } from "@/storefront/fields";
import { readPhone } from "@/storefront/phone";
import {
  bookingDone,
  bookingKeyFor,
  dayInFull,
  dayLabel,
  daysBetween,
  guestsLabel,
  type ReserveProblem,
  reserveProblem,
  timeLabel,
  todayIn,
  whenLabel,
} from "./reserve-rules";

const label = "grid gap-1.5 font-bold text-[14px]";
const errorText = "m-0 font-semibold text-[14px] text-destructive";
const legend = "mb-2.5 p-0 font-bold text-[16px]";
const chip =
  "flex min-h-[46px] min-w-[52px] cursor-pointer items-center justify-center rounded-button border border-line bg-transparent whitespace-nowrap px-3.5 font-semibold has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-page has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2";

/** The most party sizes and days shown as buttons before a list takes over. */
const mostSizes = 8;
const mostDays = 5;

export type ReserveFormProps = {
  locationId: string;
  locationName: string;
  phone?: string;
  /** "(217) 555-0100", ready to show. */
  phoneLabel?: string;
  /** The location's country, to read a number typed without a country code. */
  countryCode?: string;
  minPartySize: number;
  maxPartySize: number;
  firstDate: string;
  lastDate: string;
  timeZone?: string;
  /** The private page a booking's link opens. */
  linkPath: string;
  turnstileSiteKey?: string;
  /** For tests: the moment the page was opened. */
  now?: Date;
};

type Times =
  | { state: "idle" | "reading" | "failed" }
  | { state: "read"; times: OpenReservationTime[] };

/**
 * Books a table: party size, day, one of the open times, and who is coming.
 * Only what the location's own options give can be picked.
 */
export function ReserveForm(props: ReserveFormProps) {
  const {
    locationId,
    locationName,
    phone,
    phoneLabel,
    minPartySize,
    maxPartySize,
    timeZone,
    turnstileSiteKey,
  } = props;
  const asGuest = !useCustomer();
  const id = useId();
  const [today] = useState(() => todayIn(timeZone, props.now ?? new Date()));
  const days = daysBetween(props.firstDate, props.lastDate);
  const sizes = Array.from(
    { length: Math.max(0, maxPartySize - minPartySize + 1) },
    (_, index) => minPartySize + index,
  );
  const [partySize, setPartySize] = useState<number | "more">(
    sizes.includes(2) ? 2 : (sizes[0] ?? minPartySize),
  );
  const [day, setDay] = useState(days[0] ?? "");
  const [times, setTimes] = useState<Times>({ state: "idle" });
  const [startsAt, setStartsAt] = useState<string>();
  const [again, setAgain] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ReserveProblem>();
  const [booked, setBooked] = useState<BookedReservationResponse>();
  const [botToken, setBotToken] = useState<string>();
  const botCheck = useRef<TurnstileInstance | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `again` asks for the same day and party once more
  useEffect(() => {
    if (partySize === "more" || !day) return setTimes({ state: "idle" });
    let current = true;
    setTimes({ state: "reading" });
    listReservationTimes(locationId, { date: day, partySize })
      .then(({ data }) => {
        if (!current) return;
        const open = data.times ?? [];
        setTimes({ state: "read", times: open });
        // A time that is no longer open is no longer picked.
        setStartsAt((picked) =>
          open.some((time) => time.startsAt === picked) ? picked : undefined,
        );
      })
      .catch(() => current && setTimes({ state: "failed" }));
    return () => {
      current = false;
    };
  }, [locationId, day, partySize, again]);

  async function book(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || partySize === "more" || !startsAt) return;
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const phone = readPhone(text("phone"), props.countryCode);
    if (!phone.ok) {
      setProblem({ text: phone.message, field: "phone" });
      event.currentTarget.querySelector<HTMLElement>('[name="phone"]')?.focus();
      return;
    }
    const request: BookReservationRequest = {
      name: text("name"),
      phone: phone.number,
      email: text("email"),
      note: text("note") || undefined,
      partySize,
      startsAt,
    };
    setBusy(true);
    setProblem(undefined);
    try {
      const { data } = await bookReservation(
        locationId,
        request,
        {
          "Idempotency-Key": bookingKeyFor({ locationId, ...request }),
          ...(botToken ? { "X-Turnstile-Token": botToken } : {}),
        },
        { asGuest },
      );
      bookingDone();
      setBooked(data);
    } catch (error) {
      const said = reserveProblem(error, phoneLabel);
      setProblem(said);
      if (said.timeGone) {
        setStartsAt(undefined);
        setAgain((count) => count + 1);
      }
    } finally {
      // A bot check's token works once.
      setBotToken(undefined);
      botCheck.current?.reset();
      setBusy(false);
    }
  }

  if (booked) {
    const { reservation, linkToken } = booked;
    return (
      <section
        aria-labelledby={`${id}-booked`}
        className="grid justify-items-start gap-3"
      >
        <h2 id={`${id}-booked`} className="sf-h m-0 text-[28px]">
          Your table is booked
        </h2>
        <p role="status" className="m-0 font-bold text-[18px]">
          {guestsLabel(reservation?.partySize)} ·{" "}
          {whenLabel(reservation?.startsAt, reservation?.timeZone ?? timeZone)}
        </p>
        <p className="m-0">
          {reservation?.locationName ?? locationName}. A confirmation is on its
          way to <b>{reservation?.email}</b>, with a link to see or cancel this
          booking.
        </p>
        {linkToken && (
          <Link
            href={`${props.linkPath}?token=${encodeURIComponent(linkToken)}`}
            className="sf-btn sf-btn-o no-underline"
          >
            See or cancel this booking
          </Link>
        )}
      </section>
    );
  }

  const shownSizes = sizes.slice(0, mostSizes);
  const moreSizes = sizes.slice(mostSizes);
  const shownDays = days.slice(0, mostDays);
  const wrong = (field: ReserveProblem["field"]) =>
    problem?.field === field ? problem : undefined;
  const describe = (field: ReserveProblem["field"]) => ({
    "aria-invalid": wrong(field) ? true : undefined,
    "aria-describedby": wrong(field) ? `${id}-${field}-error` : undefined,
  });
  const fieldError = (field: ReserveProblem["field"]) =>
    wrong(field) && (
      <span id={`${id}-${field}-error`} className={errorText}>
        {problem?.text}
      </span>
    );
  const picked = times.state === "read" && startsAt !== undefined;

  return (
    <form onSubmit={book} aria-label="Book a table" className="grid gap-6">
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className={legend}>How many guests?</legend>
        <div className="flex flex-wrap gap-2">
          {shownSizes.map((size) => (
            <label key={size} className={chip}>
              <input
                type="radio"
                name="partySize"
                className="sr-only"
                checked={partySize === size}
                onChange={() => setPartySize(size)}
              />
              {size}
              <span className="sr-only">
                {size === 1 ? " guest" : " guests"}
              </span>
            </label>
          ))}
          {moreSizes.length > 0 && (
            <select
              aria-label="More guests"
              className={`${input} w-auto`}
              value={
                typeof partySize === "number" && moreSizes.includes(partySize)
                  ? partySize
                  : ""
              }
              onChange={(event) => setPartySize(Number(event.target.value))}
            >
              <option value="" disabled>
                More
              </option>
              {moreSizes.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          )}
          <label className={chip}>
            <input
              type="radio"
              name="partySize"
              className="sr-only"
              checked={partySize === "more"}
              onChange={() => setPartySize("more")}
            />
            {maxPartySize + 1} or more
          </label>
        </div>
      </fieldset>

      {partySize === "more" ? (
        <p
          role="status"
          className="m-0 rounded-[calc(var(--sf-r)*0.5)] bg-band p-4"
        >
          Tables for {maxPartySize + 1} or more are not booked online.{" "}
          {phone ? (
            <>
              Please call {locationName} on{" "}
              <a href={`tel:${phone}`} className="font-bold">
                {phoneLabel ?? phone}
              </a>
              .
            </>
          ) : (
            "Please contact the restaurant."
          )}
        </p>
      ) : (
        <>
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className={legend}>Which day?</legend>
            <div className="flex flex-wrap items-center gap-2">
              {shownDays.map((one) => (
                <label key={one} className={chip}>
                  <input
                    type="radio"
                    name="day"
                    className="sr-only"
                    checked={day === one}
                    onChange={() => setDay(one)}
                  />
                  {dayLabel(one, today)}
                </label>
              ))}
              {days.length > mostDays && (
                <label className="flex items-center gap-2 whitespace-nowrap font-semibold text-[14px]">
                  Pick a date
                  <input
                    type="date"
                    className={`${input} w-auto`}
                    min={days[0]}
                    max={days.at(-1)}
                    value={day}
                    onChange={(event) =>
                      days.includes(event.target.value) &&
                      setDay(event.target.value)
                    }
                  />
                </label>
              )}
            </div>
          </fieldset>

          <fieldset className="m-0 min-w-0 border-0 p-0" aria-live="polite">
            <legend className={legend}>What time?</legend>
            {times.state === "reading" && (
              <p className="m-0 text-quiet">Reading the open times…</p>
            )}
            {times.state === "failed" && (
              <p className="m-0">
                We could not read the open times.{" "}
                <button
                  type="button"
                  className="cursor-pointer border-0 bg-transparent p-0 font-bold text-ink underline"
                  onClick={() => setAgain((count) => count + 1)}
                >
                  Try again
                </button>
              </p>
            )}
            {times.state === "read" && times.times.length === 0 && (
              <p className="m-0">
                No tables are open for {guestsLabel(partySize)} on{" "}
                {dayInFull(day)}. Try another day.
              </p>
            )}
            {times.state === "read" && times.times.length > 0 && (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(104px,1fr))] gap-2">
                {times.times.map((time) => (
                  <label key={time.startsAt} className={chip}>
                    <input
                      type="radio"
                      name="time"
                      className="sr-only"
                      required
                      checked={startsAt === time.startsAt}
                      onChange={() => setStartsAt(time.startsAt)}
                    />
                    {timeLabel(time.startsAt, timeZone)}
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          <div className="grid gap-4 border-line border-t pt-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>
                Full name
                <input
                  name="name"
                  className={input}
                  autoComplete="name"
                  required
                  maxLength={100}
                  {...describe("name")}
                />
                {fieldError("name")}
              </label>
              <label className={label}>
                Phone number
                <input
                  name="phone"
                  type="tel"
                  className={input}
                  autoComplete="tel"
                  required
                  maxLength={30}
                  {...describe("phone")}
                />
                {fieldError("phone")}
              </label>
            </div>
            <label className={label}>
              Email
              <input
                name="email"
                type="email"
                className={input}
                autoComplete="email"
                required
                maxLength={254}
                {...describe("email")}
              />
              {fieldError("email")}
            </label>
            <label className={label}>
              Anything we should know? (optional)
              <textarea
                name="note"
                className={`${area} min-h-[90px]`}
                maxLength={500}
                {...describe("note")}
              />
              {fieldError("note")}
            </label>
            {turnstileSiteKey && (
              <Turnstile
                ref={botCheck}
                siteKey={turnstileSiteKey}
                onSuccess={setBotToken}
              />
            )}
            {problem && (
              <p
                role="alert"
                className={
                  problem.field
                    ? "sr-only"
                    : "m-0 rounded-[calc(var(--sf-r)*0.5)] border border-destructive px-3.5 py-2.5 font-semibold"
                }
              >
                {problem.text}
              </p>
            )}
            <div className="grid gap-2.5">
              {/* The board's button: the booking in words at its right. */}
              <button
                type="submit"
                disabled={busy || !picked}
                className="sf-btn w-full cursor-pointer flex-wrap justify-between gap-x-4 gap-y-0 whitespace-normal border-0 bg-brand py-2 text-on-brand disabled:cursor-not-allowed disabled:opacity-60"
              >
                {/* The space keeps the two apart in the button's spoken name. */}
                <span>{busy ? "Booking…" : "Confirm reservation"}</span>{" "}
                {picked && (
                  <span className="font-medium" data-summary>
                    {`${guestsLabel(partySize)} · ${dayLabel(day, today)} · ${timeLabel(startsAt, timeZone)}`}
                  </span>
                )}
              </button>
              {!picked && (
                <p className="m-0 text-center font-semibold" data-summary>
                  Pick a time to go on.
                </p>
              )}
            </div>
            <p className="m-0 text-center text-[14px] text-quiet">
              We will email you a confirmation, with a link to cancel.
            </p>
          </div>
        </>
      )}
    </form>
  );
}
