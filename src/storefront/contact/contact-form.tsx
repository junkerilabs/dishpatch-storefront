"use client";

import type { TurnstileInstance } from "@marsidev/react-turnstile";
import { type FormEvent, useId, useRef, useState } from "react";
import { sendContactMessage } from "@/api/generated/endpoints/contact-message-controller/contact-message-controller";
import type { SendContactMessageRequestSubject } from "@/api/generated/model";
import { BotCheck } from "@/components/bot-check";
import { area, input } from "@/storefront/fields";
import { readPhone } from "@/storefront/phone";
import { type ContactProblem, contactProblem } from "./contact-problems";

const label = "grid gap-1.5 font-bold text-[14px]";
const errorText = "m-0 font-semibold text-[14px] text-destructive";

/** The backend's subjects, in the guest's words. */
export const subjects: [SendContactMessageRequestSubject, string][] = [
  ["QUESTION", "A general question"],
  ["ORDER_PROBLEM", "A problem with an order"],
  ["FEEDBACK", "Feedback"],
  ["OTHER", "Something else"],
];

export type ContactFormProps = {
  restaurant: string;
  /** `countryCode` reads a phone number typed without a country code. */
  locations: { id: string; name: string; countryCode?: string }[];
  turnstileSiteKey?: string;
};

/**
 * A message to one of the restaurant's locations. After it is sent the form
 * is gone and nothing the guest typed is kept; after an error every word
 * stays.
 */
export function ContactForm({
  restaurant,
  locations,
  turnstileSiteKey,
}: ContactFormProps) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<ContactProblem>();
  const [botToken, setBotToken] = useState<string>();
  const botCheck = useRef<TurnstileInstance | null>(null);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const locationId = text("location") || locations[0]?.id;
    if (!locationId) return;
    const typed = text("phone");
    const phone = typed
      ? readPhone(
          typed,
          locations.find((one) => one.id === locationId)?.countryCode,
        )
      : undefined;
    if (phone && !phone.ok) {
      setProblem({ text: phone.message, field: "phone" });
      event.currentTarget.querySelector<HTMLElement>('[name="phone"]')?.focus();
      return;
    }
    setBusy(true);
    setProblem(undefined);
    try {
      await sendContactMessage(
        locationId,
        {
          name: text("name"),
          email: text("email"),
          phone: phone?.ok ? phone.number : undefined,
          subject: text("subject") as SendContactMessageRequestSubject,
          message: text("message"),
        },
        botToken ? { "X-Turnstile-Token": botToken } : undefined,
      );
      setSent(true);
    } catch (error) {
      setProblem(contactProblem(error));
    } finally {
      // A bot check's token works once.
      setBotToken(undefined);
      botCheck.current?.reset();
      setBusy(false);
    }
  }

  if (sent)
    return (
      <section
        aria-labelledby={`${id}-sent`}
        className="grid justify-items-start gap-3"
      >
        <h2 id={`${id}-sent`} className="sf-h m-0 text-[26px]">
          {restaurant} has your message
        </h2>
        <p role="status" className="m-0">
          A copy is on its way to your email. Someone at the restaurant will
          reply to the address you gave.
        </p>
        <button
          type="button"
          className="sf-btn sf-btn-o cursor-pointer"
          onClick={() => setSent(false)}
        >
          Send another message
        </button>
      </section>
    );

  const wrong = (field: ContactProblem["field"]) =>
    problem?.field === field ? problem : undefined;
  const fieldError = (field: ContactProblem["field"]) =>
    wrong(field) && (
      <span id={`${id}-${field}-error`} className={errorText}>
        {problem?.text}
      </span>
    );
  const describe = (field: ContactProblem["field"]) => ({
    "aria-invalid": wrong(field) ? true : undefined,
    "aria-describedby": wrong(field) ? `${id}-${field}-error` : undefined,
  });

  return (
    <form onSubmit={send} aria-label="Send a message" className="grid gap-4">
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
      </div>
      {/* As the board has it: the phone beside the subject, then the location. */}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          Phone number (optional)
          <input
            name="phone"
            type="tel"
            className={input}
            autoComplete="tel"
            maxLength={30}
            {...describe("phone")}
          />
          {fieldError("phone")}
        </label>
        <label className={label}>
          What is it about?
          <select name="subject" className={input} required defaultValue="">
            <option value="" disabled>
              Choose one
            </option>
            {subjects.map(([value, words]) => (
              <option key={value} value={value}>
                {words}
              </option>
            ))}
          </select>
        </label>
      </div>
      {locations.length > 1 && (
        <label className={label}>
          Which location?
          <select name="location" className={input} required defaultValue="">
            <option value="" disabled>
              Choose one
            </option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className={label}>
        Your message
        <textarea
          name="message"
          className={`${area} min-h-[150px]`}
          required
          maxLength={2000}
          {...describe("message")}
        />
        {fieldError("message")}
      </label>
      {turnstileSiteKey && (
        <BotCheck
          ref={botCheck}
          siteKey={turnstileSiteKey}
          options={{ action: "contact-message" }}
          onSuccess={setBotToken}
          onExpire={() => setBotToken(undefined)}
        />
      )}
      {problem && !problem.field && (
        <p
          role="alert"
          className="m-0 rounded-[calc(var(--sf-r)*0.5)] border border-destructive px-3.5 py-2.5 font-semibold"
        >
          {problem.text}
        </p>
      )}
      {problem?.field && (
        <p role="alert" className="sr-only">
          {problem.text}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <button
          type="submit"
          disabled={busy}
          className="sf-btn cursor-pointer justify-center border-0 bg-brand text-on-brand disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? "Sending…" : "Send message"}
        </button>
        <p className="m-0 text-[14px] text-quiet">
          We only use your details to reply to you.
        </p>
      </div>
    </form>
  );
}
