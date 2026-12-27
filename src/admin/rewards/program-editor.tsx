"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { ifMatch } from "@/api/etag";
import {
  replaceLoyaltySettings,
  useGetLoyaltySettings,
  useGetLoyaltyStats,
} from "@/api/generated/endpoints/loyalty-settings-controller/loyalty-settings-controller";
import type { SettingsResponse } from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { EditConflict } from "@/components/admin/edit-conflict";
import { Check, Field, Input } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { versionTag } from "../menu/menu-rules";
import { isEditConflict } from "../problems";
import { usePromoSetting } from "../promos/use-promo-setting";
import { useUnsavedChanges } from "../use-unsaved-changes";
import {
  checkProgram,
  lowerWorthWarning,
  monthSoFar,
  offWarning,
  type ProgramErrors,
  type ProgramForm,
  programExample,
  programFormOf,
  rewardProblem,
} from "./reward-rules";

const toggled = (list: string[], id: string, on: boolean) =>
  on ? [...new Set([...list, id])] : list.filter((entry) => entry !== id);

/** The rules of the rewards program: earning, paying with points, tiers. */
export function ProgramEditor() {
  const { owner, signedIn, ready, timeZone, locations, words } =
    usePromoSetting({ menu: false });
  const { currency } = words;
  const queries = useQueryClient();
  const read = useGetLoyaltySettings({ query: { enabled: ready && owner } });
  const [saved, setSaved] = useState<SettingsResponse>();
  const loaded = read.data?.data;
  const settings =
    saved && (saved.version ?? 0) >= (loaded?.version ?? 0) ? saved : loaded;
  const [now] = useState(() => new Date());
  const stats = useGetLoyaltyStats(monthSoFar(now, timeZone), {
    query: { enabled: ready && owner, retry: false },
  }).data?.data;
  const held = {
    members: stats?.membersWithPoints,
    points: stats?.outstandingPoints,
  };

  const [typed, setTyped] = useState<ProgramForm>();
  const start = programFormOf(settings);
  const form = typed ?? start;
  const dirty =
    typed !== undefined && JSON.stringify(typed) !== JSON.stringify(start);
  useUnsavedChanges(dirty);

  const [errors, setErrors] = useState<ProgramErrors>({});
  const [problem, setProblem] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const set = <K extends keyof ProgramForm>(
    field: K,
    value: ProgramForm[K],
  ) => {
    setTyped({ ...form, [field]: value });
    setDone(false);
  };
  const checked = checkProgram(form);
  const before = checkProgram(start).request;
  const lower = checked.request
    ? lowerWorthWarning(before, checked.request, held, currency)
    : undefined;

  async function save() {
    setErrors(checked.errors);
    setProblem(undefined);
    setDone(false);
    if (!checked.request || !settings) return;
    setBusy(true);
    try {
      const { data } = await replaceLoyaltySettings(
        checked.request,
        ifMatch(versionTag(settings)),
      );
      setSaved(data);
      setTyped(undefined);
      setErrors({});
      setConflict(false);
      setDone(true);
      await queries.invalidateQueries({
        predicate: ({ queryKey }) =>
          typeof queryKey[0] === "string" &&
          queryKey[0].startsWith("/api/v1/loyalty"),
      });
    } catch (error) {
      if (isEditConflict(error)) setConflict(true);
      else setProblem(rewardProblem(error));
    } finally {
      setBusy(false);
    }
  }

  if (signedIn && !owner)
    return (
      <PageMain>
        <PageHeader title="Rewards program" />
        <Notice tone="info" title="The program’s rules are an owner’s to set">
          <p>
            You can read them on{" "}
            <Link href="/admin/promos" className="font-semibold underline">
              Rewards and promos
            </Link>
            .
          </p>
        </Notice>
      </PageMain>
    );
  if (read.error && !settings)
    return (
      <PageMain>
        <PageHeader title="Rewards program" />
        <Notice tone="bad" title="The program could not be loaded">
          <p>{rewardProblem(read.error)}</p>
          <Button small className="mt-2" onClick={() => read.refetch()}>
            Try again
          </Button>
        </Notice>
      </PageMain>
    );

  const loading = !ready || !settings;
  const number = (
    field: keyof ProgramErrors & keyof ProgramForm,
    label: string,
    hint?: string,
    decimal = false,
  ) => (
    <Field label={label} hint={hint} error={errors[field]}>
      {(props) => (
        <Input
          {...props}
          inputMode={decimal ? "decimal" : "numeric"}
          value={form[field] as string}
          onChange={(event) => set(field, event.target.value as never)}
        />
      )}
    </Field>
  );

  return (
    <PageMain>
      <PageHeader
        title="Rewards program"
        sub="What guests earn and what their points are worth"
      >
        <Button
          disabled={!dirty || busy}
          onClick={() => {
            setTyped(undefined);
            setErrors({});
            setProblem(undefined);
          }}
        >
          Discard changes
        </Button>
        <Button
          variant="primary"
          busy={busy}
          disabled={loading}
          onClick={() => void save()}
        >
          {busy ? "Saving…" : "Save program"}
        </Button>
      </PageHeader>
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link
          href="/admin/promos"
          className="font-semibold underline underline-offset-[3px]"
        >
          Rewards and promos
        </Link>
        <span className="text-mut"> / Rewards program</span>
      </nav>
      {done && !dirty ? (
        <Notice tone="ok">
          <p>Saved. Orders from now on follow the new rules.</p>
        </Notice>
      ) : null}
      {problem ? (
        <Notice tone="bad" title="The program was not saved">
          <p>{problem}</p>
        </Notice>
      ) : null}
      {conflict ? (
        <EditConflict
          loading={read.isFetching}
          onLoadNewer={async () => {
            const newer = await read.refetch();
            setSaved(newer.data?.data);
            setConflict(false);
          }}
        />
      ) : null}

      <fieldset
        disabled={loading || busy}
        className="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-[clamp(14px,1.8vw,20px)] border-0 p-0 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"
      >
        <div className="grid min-w-0 gap-[clamp(14px,1.8vw,20px)]">
          <Card aria-labelledby="program-on">
            <CardHead id="program-on" title="The program" />
            <div className="grid gap-3 px-4 pb-4">
              <Check
                label="The rewards program is on"
                checked={form.enabled}
                onChange={(event) => set("enabled", event.target.checked)}
              />
              {start.enabled && !form.enabled ? (
                <Notice tone="warn" quiet>
                  <p>{offWarning(held)}</p>
                </Notice>
              ) : null}
            </div>
          </Card>

          <Card aria-labelledby="program-earn">
            <CardHead id="program-earn" title="Earning points" />
            <div className="grid gap-4 px-4 pb-4 sm:grid-cols-2">
              {number(
                "pointsPerDollar",
                "Points for each 1.00 spent",
                "0 means orders earn nothing.",
                true,
              )}
              {number(
                "signupBonus",
                "Points with a member’s first order",
                "0 for none.",
              )}
            </div>
          </Card>

          <Card aria-labelledby="program-pay">
            <CardHead
              id="program-pay"
              title="Paying with points"
              sub="Members take money off an order at checkout, in whole blocks of points."
            />
            <div className="grid gap-4 px-4 pb-4">
              <Check
                label="Members can pay with points at checkout"
                checked={form.pointsDiscountEnabled}
                onChange={(event) =>
                  set("pointsDiscountEnabled", event.target.checked)
                }
              />
              {form.pointsDiscountEnabled ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {number("redeemPoints", "Points in one block")}
                  {number(
                    "redeemValue",
                    "What one block takes off",
                    undefined,
                    true,
                  )}
                  {number(
                    "minRedeemPoints",
                    "Fewest points a member can use",
                    "At least one block.",
                  )}
                  {number(
                    "maxRedeemPercent",
                    "Most of an order points can pay, in percent",
                    "From 1 to 100.",
                  )}
                </div>
              ) : null}
              {lower ? (
                <Notice tone="warn" title="Check this before you save">
                  <p>{lower}</p>
                </Notice>
              ) : null}
            </div>
          </Card>

          <Card aria-labelledby="program-more">
            <CardHead id="program-more" title="Expiry and tiers" />
            <div className="grid gap-4 px-4 pb-4">
              <Check
                label="Points expire when a member stops ordering"
                checked={form.expiryEnabled}
                onChange={(event) => set("expiryEnabled", event.target.checked)}
              />
              {form.expiryEnabled
                ? number(
                    "expiryMonths",
                    "Months without an order before points expire",
                    "From 1 to 120.",
                  )
                : null}
              <Check
                label="Members move up tiers"
                checked={form.tiersEnabled}
                onChange={(event) => set("tiersEnabled", event.target.checked)}
              />
              {form.tiersEnabled
                ? number(
                    "tierWindowMonths",
                    "Months of earning that count toward a tier",
                    "0 counts everything a member ever earned.",
                  )
                : null}
            </div>
          </Card>
        </div>

        <div className="grid min-w-0 gap-[clamp(14px,1.8vw,20px)]">
          <Card aria-labelledby="program-example">
            <CardHead id="program-example" title="What this means" />
            <p className="px-4 pb-4 text-[15px]" aria-live="polite">
              {checked.request
                ? programExample(checked.request, currency)
                : "Fill in the rules to see an example."}
            </p>
          </Card>
          <Card aria-labelledby="program-where">
            <CardHead
              id="program-where"
              title="Where it runs"
              sub="Tick nothing and the program runs at every location."
            />
            <fieldset className="m-0 min-w-0 border-0 px-4 pb-4">
              <legend className="sr-only">Only at these locations</legend>
              <div className="flex flex-wrap gap-x-6">
                {locations.map((location) => (
                  <Check
                    key={location.id}
                    label={location.name}
                    checked={form.locationIds.includes(location.id ?? "")}
                    onChange={(event) =>
                      set(
                        "locationIds",
                        toggled(
                          form.locationIds,
                          location.id ?? "",
                          event.target.checked,
                        ),
                      )
                    }
                  />
                ))}
              </div>
            </fieldset>
          </Card>
        </div>
      </fieldset>
    </PageMain>
  );
}
