"use client";

import { type FormEvent, useId, useState } from "react";
import { setMyLoyaltyBirthday } from "@/api/generated/endpoints/loyalty-member-controller/loyalty-member-controller";
import type { MemberView } from "@/api/generated/model";
import {
  accountCard,
  accountHeading,
  accountInput,
  accountLabel,
  accountPrimary,
  Said,
} from "./account-frame";
import { accountProblem } from "./account-problems";
import { daysIn, midSentence, months } from "./rewards-rules";

const note = "m-0 text-[14px] text-quiet";
type Outcome = { ok: boolean; text: string } | undefined;

/** The month and day of the customer's birthday, and what it is good for. */
export function Birthday({
  member,
  treat,
  offersOn = true,
  onSaved,
}: {
  member: MemberView;
  /** What the restaurant emails for it: "A free Gulab Jamun". */
  treat?: string;
  /** Whether the customer gets the restaurant's offers by email. */
  offersOn?: boolean;
  onSaved: (member: MemberView) => void;
}) {
  const [month, setMonth] = useState(member.birthMonth ?? 0);
  const [day, setDay] = useState(member.birthDay ?? 0);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();
  const id = useId();

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !month || !day) return;
    setBusy(true);
    setOutcome(undefined);
    try {
      const { data } = await setMyLoyaltyBirthday({ month, day });
      onSaved(data);
      setOutcome({ ok: true, text: "Birthday saved." });
    } catch (error) {
      setOutcome({ ok: false, text: accountProblem(error) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-h`} className={accountCard}>
      <h2 id={`${id}-h`} className={accountHeading}>
        Your birthday
      </h2>
      <p className={note}>
        {treat
          ? `Add it at least a week before, and we email you a treat: ${midSentence(treat)}. We keep the month and day, never the year.`
          : "Used only for a birthday bonus when the restaurant offers one. We keep the month and day, never the year."}
      </p>
      <form onSubmit={save} className="grid gap-4">
        <div className="grid grid-cols-2 gap-4">
          <label className={accountLabel}>
            Month
            <select
              className={accountInput}
              value={month}
              required
              onChange={(event) => {
                const next = Number(event.target.value);
                setMonth(next);
                if (day > daysIn(next)) setDay(0);
              }}
            >
              <option value={0} disabled>
                Choose
              </option>
              {months.map((name, index) => (
                <option key={name} value={index + 1}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className={accountLabel}>
            Day
            <select
              className={accountInput}
              value={day}
              required
              onChange={(event) => setDay(Number(event.target.value))}
            >
              <option value={0} disabled>
                Choose
              </option>
              {Array.from({ length: daysIn(month || 1) }, (_, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the days of a month, in order
                <option key={index} value={index + 1}>
                  {index + 1}
                </option>
              ))}
            </select>
          </label>
        </div>
        {treat && !offersOn && (
          <p className="m-0 font-semibold text-[14px]">
            The treat comes with the restaurant’s offers by email. Switch those
            on to get it.
          </p>
        )}
        <Said ok={outcome?.ok} text={outcome?.text} />
        <button
          type="submit"
          disabled={busy || !month || !day}
          className={`${accountPrimary} justify-self-start`}
        >
          {busy ? "Saving…" : "Save birthday"}
        </button>
      </form>
    </section>
  );
}
