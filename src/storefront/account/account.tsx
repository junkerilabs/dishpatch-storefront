"use client";

import { type FormEvent, useEffect, useId, useState } from "react";
import { getBirthdayTreat } from "@/api/generated/endpoints/birthday-treat-controller/birthday-treat-controller";
import { getMyLoyalty } from "@/api/generated/endpoints/loyalty-member-controller/loyalty-member-controller";
import {
  changeEmailPreferences,
  getEmailPreferences,
} from "@/api/generated/endpoints/order-email-settings-controller/order-email-settings-controller";
import {
  changeEmail,
  getProfile,
  resendVerification,
} from "@/api/generated/endpoints/profile-controller/profile-controller";
import type { EmailPreferences, MemberView } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { changeOwnPassword, profileChanged, useSession } from "@/api/session";
import { useCustomer } from "@/storefront/customer";
import { readPhone, typedPhone } from "@/storefront/phone";
import {
  accountCard,
  accountHeading,
  accountInput,
  accountLabel,
  accountPrimary,
  accountQuiet,
  Said,
} from "./account-frame";
import { accountProblem } from "./account-problems";
import { Addresses } from "./addresses";
import { Birthday } from "./birthday";
import { saveProfile } from "./save-profile";
import { SavedCards } from "./saved-cards";

const heading = accountHeading;
const note = "m-0 text-[14px] text-quiet";

type Outcome = { ok: boolean; text: string } | undefined;

/** One form's run: busy while it is sent, then what came of it. */
function useSend() {
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();
  async function send(work: () => Promise<string>) {
    if (busy) return false;
    setBusy(true);
    setOutcome(undefined);
    try {
      setOutcome({ ok: true, text: await work() });
      return true;
    } catch (error) {
      setOutcome({ ok: false, text: accountProblem(error) });
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, outcome, send };
}

function Details({ countryCode }: { countryCode: string }) {
  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const [name, setName] = useState(profile?.name ?? "");
  const saved = profile?.phone ? typedPhone(profile.phone, countryCode) : "";
  const [phone, setPhone] = useState(saved);
  const [phoneProblem, setPhoneProblem] = useState<string>();
  const { busy, outcome, send } = useSend();
  const resend = useSend();
  const id = useId();

  function save(event: FormEvent) {
    event.preventDefault();
    // Only a number that was changed is read and sent. An empty one removes it.
    const changed = phone.trim() !== saved;
    const read =
      changed && phone.trim() ? readPhone(phone, countryCode) : undefined;
    setPhoneProblem(read && !read.ok ? read.message : undefined);
    if (read && !read.ok) return;
    void send(async () => {
      try {
        await saveProfile({
          name: name.trim(),
          ...(changed ? { phone: read?.number ?? null } : {}),
        });
        return "Saved.";
      } catch (error) {
        if (error instanceof ApiProblem && error.status === 412) {
          const latest = await getProfile();
          profileChanged(latest.data);
          setName(latest.data.name ?? "");
          setPhone(
            latest.data.phone ? typedPhone(latest.data.phone, countryCode) : "",
          );
        }
        throw error;
      }
    });
  }

  return (
    <section aria-labelledby={`${id}-h`} className={accountCard}>
      <h2 id={`${id}-h`} className={heading}>
        Personal details
      </h2>
      <form onSubmit={save} className="grid gap-4">
        <label className={accountLabel}>
          Full name
          <input
            className={accountInput}
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            required
            maxLength={200}
          />
        </label>
        <div className={accountLabel}>
          <label htmlFor={`${id}-phone`}>Mobile number (optional)</label>
          <input
            id={`${id}-phone`}
            className={accountInput}
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            autoComplete="tel"
            aria-invalid={phoneProblem ? true : undefined}
            aria-describedby={phoneProblem ? `${id}-phone-error` : undefined}
          />
        </div>
        {phoneProblem ? (
          <Said id={`${id}-phone-error`} text={phoneProblem} />
        ) : (
          <Said ok={outcome?.ok} text={outcome?.text} />
        )}
        <button
          type="submit"
          disabled={busy || !name.trim()}
          className={`${accountPrimary} justify-self-start`}
        >
          {busy ? "Saving…" : "Save changes"}
        </button>
      </form>
      <div className="grid gap-1.5 border-line border-t pt-4">
        <span className="font-bold text-[14px]">Email</span>
        <span className="[overflow-wrap:anywhere]">{profile?.email}</span>
        {profile?.emailVerified === false && (
          <>
            <p className={note}>
              This address is not confirmed yet. Use the link in the email we
              sent you.
            </p>
            <Said ok={resend.outcome?.ok} text={resend.outcome?.text} />
            <button
              type="button"
              disabled={resend.busy}
              className={`${accountQuiet} justify-self-start`}
              onClick={() =>
                void resend.send(async () => {
                  await resendVerification();
                  return "We sent the link again. Check your inbox.";
                })
              }
            >
              {resend.busy ? "Sending…" : "Send the link again"}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function Email() {
  const [newEmail, setNewEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const { busy, outcome, send } = useSend();
  const id = useId();

  async function save(event: FormEvent) {
    event.preventDefault();
    const address = newEmail.trim();
    const sent = await send(async () => {
      await changeEmail({ currentPassword, newEmail: address });
      return `We sent a link to ${address}. Your email changes only once that link is opened. Until then you sign in with the address you use now.`;
    });
    if (sent) {
      setNewEmail("");
      setCurrentPassword("");
    }
  }

  return (
    <section aria-labelledby={`${id}-h`} className={accountCard}>
      <h2 id={`${id}-h`} className={heading}>
        Change email
      </h2>
      <form onSubmit={save} className="grid gap-4">
        <label className={accountLabel}>
          New email address
          <input
            className={accountInput}
            type="email"
            value={newEmail}
            onChange={(event) => setNewEmail(event.target.value)}
            autoComplete="email"
            required
            maxLength={254}
          />
        </label>
        <label className={accountLabel}>
          Current password
          <input
            className={accountInput}
            type="password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        <Said ok={outcome?.ok} text={outcome?.text} />
        <button
          type="submit"
          disabled={busy}
          className={`${accountPrimary} justify-self-start`}
        >
          {busy ? "Sending…" : "Send the link"}
        </button>
      </form>
    </section>
  );
}

function Password() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [shown, setShown] = useState(false);
  const { busy, outcome, send } = useSend();
  const id = useId();

  async function save(event: FormEvent) {
    event.preventDefault();
    const changed = await send(async () => {
      await changeOwnPassword({ currentPassword, newPassword });
      return "Your password is changed. Your other devices have been signed out.";
    });
    if (changed) {
      setCurrentPassword("");
      setNewPassword("");
    }
  }

  return (
    <section aria-labelledby={`${id}-h`} className={accountCard}>
      <h2 id={`${id}-h`} className={heading}>
        Change password
      </h2>
      <p className={note}>
        Changing your password signs you out on your other devices. You stay
        signed in here.
      </p>
      <form onSubmit={save} className="grid gap-4">
        <label className={accountLabel}>
          Current password
          <input
            className={accountInput}
            type={shown ? "text" : "password"}
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        <label className={accountLabel}>
          New password
          <input
            className={accountInput}
            type={shown ? "text" : "password"}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            autoComplete="new-password"
            required
            minLength={8}
            aria-describedby={`${id}-hint`}
          />
          <span id={`${id}-hint`} className="font-normal text-quiet">
            At least 8 characters.
          </span>
        </label>
        <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5">
          <input
            type="checkbox"
            className="size-5"
            checked={shown}
            onChange={(event) => setShown(event.target.checked)}
          />
          Show passwords
        </label>
        <Said ok={outcome?.ok} text={outcome?.text} />
        <button
          type="submit"
          disabled={busy}
          className={`${accountPrimary} justify-self-start`}
        >
          {busy ? "Changing…" : "Change password"}
        </button>
      </form>
    </section>
  );
}

const switchBox =
  "relative order-2 mt-0.5 h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-line transition-colors before:absolute before:top-0.5 before:left-0.5 before:size-6 before:rounded-full before:bg-card before:transition-transform checked:bg-brand checked:before:translate-x-5 disabled:opacity-60";

/** Which optional emails the customer gets: about orders, and offers. */
function Notifications({
  restaurant,
  choices,
  onChoices,
}: {
  restaurant: string;
  choices: EmailPreferences | "unread" | undefined;
  onChoices: (choices: EmailPreferences) => void;
}) {
  const { busy, outcome, send } = useSend();
  const id = useId();
  const read = choices === "unread" ? undefined : choices;

  function choose(next: EmailPreferences, said: string) {
    const before = read;
    // Shown at once, and put back if the backend refuses.
    onChoices(next);
    void send(async () => {
      const { data } = await changeEmailPreferences(next);
      onChoices(data);
      return said;
    }).then((saved) => saved || (before && onChoices(before)));
  }

  return (
    <section aria-labelledby={`${id}-h`} className={accountCard}>
      <h2 id={`${id}-h`} className={heading}>
        Notifications
      </h2>
      {choices === "unread" ? (
        <Said text="We could not read your email settings. Reload the page to try again." />
      ) : (
        <>
          <label className="flex min-h-[44px] cursor-pointer items-start justify-between gap-3">
            <input
              type="checkbox"
              role="switch"
              aria-checked={read?.orderUpdates ?? false}
              className={switchBox}
              checked={read?.orderUpdates ?? false}
              disabled={!read || busy}
              onChange={(event) => {
                const on = event.target.checked;
                // Offers left out stay as they are.
                choose(
                  { ...read, orderUpdates: on },
                  `Order update emails are ${on ? "on" : "off"}.`,
                );
              }}
            />
            <span className="grid gap-0.5">
              <span className="font-bold">Order updates by email</span>
              <span className={note}>
                Emails when your order is accepted, ready or on its way. This
                doesn’t change the confirmation, or a cancellation.
              </span>
            </span>
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-start justify-between gap-3">
            <input
              type="checkbox"
              role="switch"
              aria-checked={read?.marketingEmails ?? false}
              className={switchBox}
              checked={read?.marketingEmails ?? false}
              disabled={!read || read.marketingEmails === undefined || busy}
              onChange={(event) => {
                const on = event.target.checked;
                choose(
                  {
                    orderUpdates: read?.orderUpdates ?? true,
                    marketingEmails: on,
                  },
                  `Offers by email are ${on ? "on" : "off"}.`,
                );
              }}
            />
            <span className="grid gap-0.5">
              <span className="font-bold">Offers by email</span>
              <span className={note}>
                {read && read.marketingEmails === undefined
                  ? "Confirm your email address first."
                  : `Offers from ${restaurant}.`}
              </span>
            </span>
          </label>
        </>
      )}
      <Said ok={outcome?.ok} text={outcome?.text} />
    </section>
  );
}

/**
 * The emails the customer chose, and the birthday treat that comes with the
 * offers while the restaurant gives one.
 */
function Emails({ restaurant }: { restaurant: string }) {
  const [choices, setChoices] = useState<EmailPreferences | "unread">();
  const [treat, setTreat] = useState<string>();
  const [member, setMember] = useState<MemberView>();

  useEffect(() => {
    let current = true;
    getEmailPreferences()
      .then(({ data }) => current && setChoices(data))
      .catch(() => current && setChoices("unread"));
    getBirthdayTreat()
      .then(async ({ data }) => {
        if (!data.treat) return;
        const standing = await getMyLoyalty();
        if (!current) return;
        setTreat(data.treat);
        setMember(standing.data);
      })
      // The treat is an extra: without it the page is whole.
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);

  return (
    <>
      <Notifications
        restaurant={restaurant}
        choices={choices}
        onChoices={setChoices}
      />
      {treat && member && (
        <div id="birthday" className="scroll-mt-4">
          <Birthday
            member={member}
            treat={treat}
            offersOn={
              choices !== "unread" && choices?.marketingEmails !== false
            }
            onSaved={setMember}
          />
        </div>
      )}
    </>
  );
}

/**
 * The signed-in person's own details and settings. Saved addresses and
 * optional emails belong to customers: the backend keeps none for someone who works
 * here, so they are not shown them.
 */
export function Account({
  restaurant,
  countryCode,
  locations,
}: {
  restaurant: string;
  countryCode: string;
  /** Each location keeps its own saved cards. */
  locations: { id?: string; name?: string }[];
}) {
  const customer = useCustomer() !== undefined;
  return (
    <>
      {/* Two stacks, so a short card never leaves a hole beside a tall one:
          who you are and how you sign in, then what ordering uses. */}
      <div className="grid min-w-0 gap-4">
        <Details countryCode={countryCode} />
        <Email />
        {customer && <Password />}
      </div>
      <div className="grid min-w-0 gap-4">
        {customer ? (
          <>
            <Addresses countryCode={countryCode} />
            <SavedCards locations={locations} />
            <Emails restaurant={restaurant} />
          </>
        ) : (
          <Password />
        )}
      </div>
    </>
  );
}
