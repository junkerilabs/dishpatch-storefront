"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useGetAdminLocation } from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import {
  getGetPayRatesQueryKey,
  removePayRate,
  setPayRate,
  useGetPayRates,
} from "@/api/generated/endpoints/pay-controller/pay-controller";
import { changePayAccess } from "@/api/generated/endpoints/user-management-controller/user-management-controller";
import type {
  AdminUserResponse,
  PayRateResponse,
  ProfileResponse,
} from "@/api/generated/model";
import { Button, LinkButton } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Field, Input } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Switch } from "@/components/admin/switch";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { useMyLocations } from "../locations";
import { problemText } from "../problems";
import { clockIn } from "../promos/promo-rules";
import { dayText } from "../time-sheets/time-rules";
import { checkRate, type PayErrors, payProblem, standingOf } from "./pay-rules";

/**
 * What a person earns by the hour, with every change of it. Only whoever sees
 * pay gets this card: the owners, and a manager whom an owner allows it.
 */
export function PayCard({
  me,
  person,
}: {
  me: ProfileResponse | undefined;
  person: AdminUserResponse;
}) {
  const id = person.id ?? "";
  const pay = useGetPayRates(id);
  // A rate is in the currency of where somebody works.
  const place = useMyLocations(me).locations[0];
  const currency =
    useGetAdminLocation(place?.id ?? "", {
      query: { enabled: Boolean(place?.id) },
    }).data?.data.currency ?? "USD";
  const today = clockIn(new Date(), place?.timeZone ?? "UTC").date;
  const queries = useQueryClient();
  const [changing, setChanging] = useState(false);
  const [removing, setRemoving] = useState<PayRateResponse>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [note, setNote] = useState<string>();

  const data = pay.data?.data;
  const rates = data?.rates ?? [];
  const standings = standingOf(rates, today);
  const now = rates[standings.indexOf("now")];
  const amount = (rate: PayRateResponse | undefined) =>
    formatMoney({ amount: rate?.hourlyRate, currency });
  const again = () =>
    queries.invalidateQueries({ queryKey: getGetPayRatesQueryKey(id) });

  async function remove() {
    if (!removing?.id) return;
    setBusy(true);
    setProblem(undefined);
    try {
      await removePayRate(id, removing.id);
      await again();
      setNote("Taken back.");
      setRemoving(undefined);
    } catch (error) {
      setProblem(payProblem(error) ?? problemText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card aria-labelledby="pay-title">
      <CardHead
        id="pay-title"
        title="Pay"
        sub="By the hour, for the labor cost beside your sales. It never shows on the till."
      />
      <div className="grid gap-3 px-4 pb-4 text-sm">
        {note ? (
          <Notice tone="ok">
            <p>{note}</p>
          </Notice>
        ) : null}
        {!data ? (
          pay.isError ? (
            <ProblemNotice
              title="The pay could not be loaded"
              error={pay.error}
              onRetry={() => void pay.refetch()}
            />
          ) : (
            <p role="status" className="text-mut">
              Loading…
            </p>
          )
        ) : (
          <>
            <p>
              {now ? (
                <>
                  <b className="font-heading text-xl font-extrabold tabular-nums">
                    {amount(now)}
                  </b>{" "}
                  an hour since {dayText(now.startsOn)}
                </>
              ) : (
                "No hourly pay yet, so their hours are in no labor cost."
              )}
            </p>
            {data.mayChange ? (
              <div>
                <Button
                  onClick={() => {
                    setNote(undefined);
                    setChanging(true);
                  }}
                >
                  {rates.length > 0 ? "Change pay" : "Set pay"}
                </Button>
              </div>
            ) : (
              <p className="text-ink2">
                {person.id === me?.id
                  ? "An owner sets your pay."
                  : "Only an owner changes it."}
              </p>
            )}
            {rates.length > 0 ? (
              <ul aria-label="Every change" className="divide-line divide-y">
                {rates.map((rate, index) => {
                  const standing = standings[index];
                  return (
                    <li
                      key={rate.id}
                      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2"
                    >
                      <span className={standing === "ended" ? "text-mut" : ""}>
                        <span
                          className={
                            standing === "ended"
                              ? "tabular-nums line-through"
                              : "font-bold tabular-nums"
                          }
                        >
                          {amount(rate)}
                        </span>{" "}
                        from {dayText(rate.startsOn)}
                        <span className="text-mut block text-[13px]">
                          {rate.endedAt
                            ? `Taken back by ${rate.endedByName || "someone"}, ${when(rate.endedAt)}`
                            : `Set by ${rate.setByName || "someone"}, ${when(rate.setAt)}`}
                        </span>
                      </span>
                      <span className="flex items-center gap-2">
                        {standing === "now" ? <Chip tone="ok">Now</Chip> : null}
                        {standing === "later" ? (
                          <Chip tone="info">Later</Chip>
                        ) : null}
                        {data.mayChange && !rate.endedAt ? (
                          <LinkButton
                            onClick={() => {
                              setNote(undefined);
                              setProblem(undefined);
                              setRemoving(rate);
                            }}
                          >
                            Take back
                            <span className="sr-only">
                              {" "}
                              {amount(rate)} from {dayText(rate.startsOn)}
                            </span>
                          </LinkButton>
                        ) : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </>
        )}
      </div>
      {changing ? (
        <ChangePayDialog
          person={person}
          currency={currency}
          today={today}
          first={rates.length === 0}
          onSaved={async () => {
            await again();
            setChanging(false);
            setNote("Pay saved.");
          }}
          onClose={() => setChanging(false)}
        />
      ) : null}
      <ConfirmDialog
        open={removing !== undefined}
        title="Take this rate back?"
        action="Take it back"
        busyAction="Taking back…"
        busy={busy}
        onConfirm={() => void remove()}
        onClose={() => setRemoving(undefined)}
        fields={
          problem ? (
            <Notice title="Not changed">
              <p>{problem}</p>
            </Notice>
          ) : undefined
        }
      >
        <p>
          {amount(removing)} from {dayText(removing?.startsOn)} then counts for
          no day, and the rate before it goes on. It stays in the list with your
          name.
        </p>
      </ConfirmDialog>
    </Card>
  );
}

const when = (instant: string | undefined) =>
  formatDate(instant, Intl.DateTimeFormat().resolvedOptions().timeZone, {
    dateStyle: "medium",
  });

/** Sets what somebody earns from a day on. */
function ChangePayDialog({
  person,
  currency,
  today,
  first,
  onSaved,
  onClose,
}: {
  person: AdminUserResponse;
  currency: string;
  today: string;
  /** Whether they never had a rate. */
  first: boolean;
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [startsOn, setStartsOn] = useState(today);
  const [errors, setErrors] = useState<PayErrors>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function save() {
    const checked = checkRate(amount, startsOn);
    setErrors(checked.errors);
    setProblem(undefined);
    if (!checked.hourlyRate || checked.errors.amount || checked.errors.startsOn)
      return;
    setBusy(true);
    try {
      await setPayRate(person.id ?? "", {
        startsOn,
        hourlyRate: checked.hourlyRate,
      });
      await onSaved();
    } catch (error) {
      setProblem(payProblem(error) ?? problemText(error));
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open
      title={`${person.name || "This person"}’s pay`}
      action="Save pay"
      busyAction="Saving…"
      variant="dark"
      busy={busy}
      onConfirm={() => void save()}
      onClose={onClose}
      fields={
        <>
          {problem ? (
            <Notice title="Not saved">
              <p>{problem}</p>
            </Notice>
          ) : null}
          <Field label={`For an hour (${currency})`} error={errors.amount}>
            {(field) => (
              <Input
                {...field}
                inputMode="decimal"
                autoComplete="off"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            )}
          </Field>
          <Field
            label="First day"
            hint={
              first
                ? "Hours before this day have no cost, so you can choose an earlier one."
                : "Hours before this day keep the pay they had."
            }
            error={errors.startsOn}
          >
            {(field) => (
              <Input
                {...field}
                type="date"
                value={startsOn}
                onChange={(event) => setStartsOn(event.target.value)}
              />
            )}
          </Field>
        </>
      }
    >
      <p>
        {first
          ? "It counts from the first day on."
          : "It counts from the first day on, and another from that same day makes way for it."}
      </p>
    </ConfirmDialog>
  );
}

/** Lets an owner allow a manager to see and set what people earn. */
export function PayAccessCard({ person }: { person: AdminUserResponse }) {
  const id = person.id ?? "";
  const pay = useGetPayRates(id);
  const queries = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const allowed = pay.data?.data.seesPay ?? false;
  const name = person.name || "this manager";

  async function change() {
    setBusy(true);
    setProblem(undefined);
    try {
      await changePayAccess(id, { allowed: !allowed });
      await queries.invalidateQueries({ queryKey: getGetPayRatesQueryKey(id) });
    } catch (error) {
      setProblem(payProblem(error) ?? problemText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHead
        title="Sees what people earn"
        sub={
          allowed
            ? `${name} sees pay and labor cost at their own locations, and sets the pay of staff there.`
            : `Off: ${name} sees hours only, and no pay.`
        }
      >
        <Switch
          label="Sees what people earn"
          checked={allowed}
          disabled={busy || !pay.data}
          onClick={() => void change()}
        />
      </CardHead>
      {problem ? (
        <div className="px-4 pb-4">
          <Notice title="Not changed">
            <p>{problem}</p>
          </Notice>
        </div>
      ) : null}
    </Card>
  );
}
