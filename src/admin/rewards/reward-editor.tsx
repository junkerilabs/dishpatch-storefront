"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ifMatch } from "@/api/etag";
import {
  createLoyaltyReward,
  updateLoyaltyReward,
  useGetLoyaltyReward,
} from "@/api/generated/endpoints/loyalty-reward-controller/loyalty-reward-controller";
import { useListLoyaltyTiers } from "@/api/generated/endpoints/loyalty-tier-controller/loyalty-tier-controller";
import type { RewardResponse } from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { EditConflict } from "@/components/admin/edit-conflict";
import {
  Check,
  Field,
  Input,
  Select,
  Textarea,
} from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { Pick } from "@/components/admin/pick";
import { versionTag } from "../menu/menu-rules";
import { isEditConflict } from "../problems";
import { usePromoSetting } from "../promos/use-promo-setting";
import { useUnsavedChanges } from "../use-unsaved-changes";
import {
  checkReward,
  type RewardErrors,
  type RewardForm,
  rewardFormOf,
  rewardKinds,
  rewardProblem,
  rewardSentence,
} from "./reward-rules";

const toggled = (list: string[], id: string, on: boolean) =>
  on ? [...new Set([...list, id])] : list.filter((entry) => entry !== id);

/** One reward members claim with points. */
export function RewardEditor({ rewardId }: { rewardId?: string }) {
  const setting = usePromoSetting();
  const { owner, signedIn, ready, timeZone, clockOf, words } = setting;
  const queries = useQueryClient();
  const router = useRouter();
  const id = rewardId;
  const read = useGetLoyaltyReward(id ?? "", {
    query: { enabled: Boolean(id) && owner },
  });
  const [saved, setSaved] = useState<RewardResponse>();
  const loaded = read.data?.data;
  const reward =
    saved && (saved.version ?? 0) >= (loaded?.version ?? 0) ? saved : loaded;
  const justMade = useSearchParams().get("saved") === "1";
  const tiers =
    useListLoyaltyTiers({ size: 50 }, { query: { enabled: ready && owner } })
      .data?.data.content ?? [];

  const [typed, setTyped] = useState<RewardForm>();
  const start = rewardFormOf(reward, timeZone);
  const form = typed ?? start;
  const dirty =
    typed !== undefined && JSON.stringify(typed) !== JSON.stringify(start);
  useUnsavedChanges(dirty);

  const [errors, setErrors] = useState<RewardErrors>({});
  const [problem, setProblem] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const set = <K extends keyof RewardForm>(field: K, value: RewardForm[K]) => {
    setTyped({ ...form, [field]: value });
    setDone(false);
  };
  const checked = checkReward(form, timeZone);

  async function save() {
    setErrors(checked.errors);
    setProblem(undefined);
    setDone(false);
    if (!checked.request) return;
    setBusy(true);
    try {
      const { data } =
        id && reward
          ? await updateLoyaltyReward(
              id,
              checked.request,
              ifMatch(versionTag(reward)),
            )
          : await createLoyaltyReward(checked.request);
      setTyped(undefined);
      setErrors({});
      setConflict(false);
      if (id) {
        setSaved(data);
        setDone(true);
      }
      await queries.invalidateQueries({
        predicate: ({ queryKey }) =>
          typeof queryKey[0] === "string" &&
          queryKey[0].startsWith("/api/v1/loyalty"),
      });
      // A new reward goes to its own page; this one is left empty for the
      // next new reward.
      if (!id) router.replace(`/admin/promos/rewards/${data.id}?saved=1`);
    } catch (error) {
      if (isEditConflict(error)) setConflict(true);
      else setProblem(rewardProblem(error));
    } finally {
      setBusy(false);
    }
  }

  const title = id ? (reward?.name ?? "Reward") : "New reward";
  if (signedIn && !owner)
    return (
      <PageMain>
        <PageHeader title="Reward" />
        <Notice tone="info" title="Rewards are an owner’s to set up">
          <p>Ask an owner if a reward needs changing.</p>
        </Notice>
      </PageMain>
    );
  if (id && read.error && !reward)
    return (
      <PageMain>
        <PageHeader title="Reward" />
        <Notice tone="bad" title="This reward could not be loaded">
          <p>{rewardProblem(read.error)}</p>
          <Button small className="mt-2" onClick={() => read.refetch()}>
            Try again
          </Button>
        </Notice>
      </PageMain>
    );

  const loading = !ready || (Boolean(id) && !reward);
  const clock = `Days are on ${clockOf ? `${clockOf}’s` : "the restaurant’s"} clock (${timeZone.replaceAll("_", " ")}).`;
  const text = (
    field:
      | "pointsCost"
      | "amountOff"
      | "percentOff"
      | "maxDiscount"
      | "minSubtotal"
      | "maxRedemptions"
      | "maxPerMember",
    label: string,
    hint?: string,
    decimal = false,
  ) => (
    <Field label={label} hint={hint} error={errors[field]}>
      {(props) => (
        <Input
          {...props}
          inputMode={decimal ? "decimal" : "numeric"}
          value={form[field]}
          onChange={(event) => set(field, event.target.value)}
        />
      )}
    </Field>
  );

  return (
    <PageMain>
      <PageHeader
        title={title}
        sub={
          id
            ? "Rewards already claimed stay as they are"
            : "Something members claim with their points"
        }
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
          {busy ? "Saving…" : "Save reward"}
        </Button>
      </PageHeader>
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link
          href="/admin/promos"
          className="font-semibold underline underline-offset-[3px]"
        >
          Rewards and promos
        </Link>
        <span className="text-mut"> / {title}</span>
      </nav>
      {(done || (justMade && id)) && !dirty ? (
        <Notice tone="ok">
          <p>
            {done
              ? "Saved. Claims from now on follow the new terms."
              : "Saved. Members can claim it now."}
          </p>
        </Notice>
      ) : null}
      {problem ? (
        <Notice tone="bad" title="The reward was not saved">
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
      {reward?.archivedAt ? (
        <Notice tone="warn" quiet title="This reward is archived">
          <p>
            Nobody can claim it. Bring it back from “Show archived rewards” on
            Rewards and promos.
          </p>
        </Notice>
      ) : null}

      <fieldset
        disabled={loading || busy}
        className="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-[clamp(14px,1.8vw,20px)] border-0 p-0 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"
      >
        <div className="grid min-w-0 gap-[clamp(14px,1.8vw,20px)]">
          <Card aria-labelledby="reward-what">
            <CardHead id="reward-what" title="The reward" />
            <div className="grid gap-4 px-4 pb-4">
              <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <Field label="Name" error={errors.name}>
                  {(props) => (
                    <Input
                      {...props}
                      value={form.name}
                      maxLength={100}
                      onChange={(event) => set("name", event.target.value)}
                    />
                  )}
                </Field>
                {text("pointsCost", "Cost in points")}
              </div>
              <Pick
                label="What the member gets"
                value={form.kind}
                onChange={(next) => set("kind", next)}
                options={rewardKinds}
              />
              {form.kind === "FREE_ITEM" ? (
                <Field
                  label="Item that is free"
                  hint="It is free when the member has it in the order."
                  error={errors.menuItemId}
                >
                  {(props) => (
                    <Select
                      {...props}
                      value={form.menuItemId}
                      onChange={(event) =>
                        set("menuItemId", event.target.value)
                      }
                    >
                      <option value="">
                        {setting.menuLoading
                          ? "Loading the menu…"
                          : "Choose an item"}
                      </option>
                      {setting.items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              ) : null}
              {form.kind === "AMOUNT_OFF"
                ? text("amountOff", "Amount to take off", undefined, true)
                : null}
              {form.kind === "PERCENT_OFF" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {text("percentOff", "Percent to take off")}
                  {text(
                    "maxDiscount",
                    "Most it can take off",
                    "Leave empty for no cap.",
                    true,
                  )}
                </div>
              ) : null}
              <Field
                label="Description"
                hint="Optional. Members read it under the name."
                error={errors.description}
              >
                {(props) => (
                  <Textarea
                    {...props}
                    rows={2}
                    maxLength={1000}
                    value={form.description}
                    onChange={(event) => set("description", event.target.value)}
                  />
                )}
              </Field>
            </div>
          </Card>

          <Card aria-labelledby="reward-limits">
            <CardHead
              id="reward-limits"
              title="Limits"
              sub="Leave a limit empty and it does not apply."
            />
            <div className="grid gap-4 px-4 pb-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {text("minSubtotal", "Smallest order", undefined, true)}
                <Field
                  label="Smallest tier"
                  hint="Members of this tier and above can claim it."
                >
                  {(props) => (
                    <Select
                      {...props}
                      value={form.minTierId}
                      onChange={(event) => set("minTierId", event.target.value)}
                    >
                      <option value="">Every member</option>
                      {tiers.map((tier) => (
                        <option key={tier.id} value={tier.id}>
                          {tier.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                {text("maxRedemptions", "Times it can be claimed in all")}
                {text("maxPerMember", "Times one member can claim it")}
                <Field label="Starts on" error={errors.startDate}>
                  {(props) => (
                    <Input
                      {...props}
                      type="date"
                      value={form.startDate}
                      onChange={(event) => set("startDate", event.target.value)}
                    />
                  )}
                </Field>
                <Field label="Ends on" error={errors.endDate}>
                  {(props) => (
                    <Input
                      {...props}
                      type="date"
                      value={form.endDate}
                      onChange={(event) => set("endDate", event.target.value)}
                    />
                  )}
                </Field>
              </div>
              <p className="text-mut text-[13px]">{clock}</p>
              <fieldset className="m-0 min-w-0 border-0 p-0">
                <legend className="p-0 text-[13px] font-bold">
                  Only at these locations
                </legend>
                <div className="flex flex-wrap gap-x-6">
                  {setting.locations.map((location) => (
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
            </div>
          </Card>
        </div>

        <div className="grid min-w-0 gap-[clamp(14px,1.8vw,20px)]">
          <Card aria-labelledby="reward-summary">
            <CardHead id="reward-summary" title="In one sentence" />
            <div className="grid gap-3 px-4 pb-4">
              <p className="text-[15px]" aria-live="polite">
                {checked.request
                  ? rewardSentence(checked.request, {
                      ...words,
                      tierName: (tierId) =>
                        tiers.find((tier) => tier.id === tierId)?.name,
                    })
                  : "Fill in the reward to see what members will get."}
              </p>
              <Check
                label="Members can claim it (untick to pause it)"
                checked={form.active}
                onChange={(event) => set("active", event.target.checked)}
              />
            </div>
          </Card>
        </div>
      </fieldset>
    </PageMain>
  );
}
