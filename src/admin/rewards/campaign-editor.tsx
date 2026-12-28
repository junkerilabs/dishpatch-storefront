"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ifMatch } from "@/api/etag";
import {
  createLoyaltyCampaign,
  updateLoyaltyCampaign,
  useGetLoyaltyCampaign,
} from "@/api/generated/endpoints/loyalty-campaign-controller/loyalty-campaign-controller";
import { useListLoyaltyTiers } from "@/api/generated/endpoints/loyalty-tier-controller/loyalty-tier-controller";
import type { CampaignResponse } from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { EditConflict } from "@/components/admin/edit-conflict";
import { Check, Field, Input, Select } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { Pick } from "@/components/admin/pick";
import { versionTag } from "../menu/menu-rules";
import { isEditConflict } from "../problems";
import { usePromoSetting } from "../promos/use-promo-setting";
import { useUnsavedChanges } from "../use-unsaved-changes";
import {
  type CampaignErrors,
  type CampaignForm,
  campaignFormOf,
  campaignKinds,
  campaignProblem,
  campaignSentence,
  checkCampaign,
  days,
  kindNotes,
} from "./campaign-rules";

const toggled = <T extends string>(list: T[], id: T, on: boolean) =>
  on ? [...new Set([...list, id])] : list.filter((entry) => entry !== id);

/** One campaign: the same form for its four kinds. */
export function CampaignEditor({ campaignId }: { campaignId?: string }) {
  const setting = usePromoSetting();
  const { owner, signedIn, ready, timeZone, clockOf, words } = setting;
  const queries = useQueryClient();
  const router = useRouter();
  const id = campaignId;
  const read = useGetLoyaltyCampaign(id ?? "", {
    query: { enabled: Boolean(id) && owner },
  });
  const [saved, setSaved] = useState<CampaignResponse>();
  const loaded = read.data?.data;
  const campaign =
    saved && (saved.version ?? 0) >= (loaded?.version ?? 0) ? saved : loaded;
  const justMade = useSearchParams().get("saved") === "1";
  const tiers =
    useListLoyaltyTiers({ size: 50 }, { query: { enabled: ready && owner } })
      .data?.data.content ?? [];

  const [typed, setTyped] = useState<CampaignForm>();
  const start = campaignFormOf(campaign, timeZone);
  const form = typed ?? start;
  const dirty =
    typed !== undefined && JSON.stringify(typed) !== JSON.stringify(start);
  useUnsavedChanges(dirty);

  const [errors, setErrors] = useState<CampaignErrors>({});
  const [problem, setProblem] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const set = <K extends keyof CampaignForm>(
    field: K,
    value: CampaignForm[K],
  ) => {
    setTyped({ ...form, [field]: value });
    setDone(false);
  };
  const checked = checkCampaign(form, timeZone);

  async function save() {
    setErrors(checked.errors);
    setProblem(undefined);
    setDone(false);
    if (!checked.request) return;
    setBusy(true);
    try {
      const { data } =
        id && campaign
          ? await updateLoyaltyCampaign(
              id,
              checked.request,
              ifMatch(versionTag(campaign)),
            )
          : await createLoyaltyCampaign(checked.request);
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
      if (!id) router.replace(`/admin/promos/campaigns/${data.id}?saved=1`);
    } catch (error) {
      if (isEditConflict(error)) setConflict(true);
      else setProblem(campaignProblem(error));
    } finally {
      setBusy(false);
    }
  }

  const title = id ? (campaign?.name ?? "Campaign") : "New campaign";
  if (signedIn && !owner)
    return (
      <PageMain>
        <PageHeader title="Campaign" />
        <Notice tone="info" title="Campaigns are an owner’s to set up">
          <p>Ask an owner if a campaign needs changing.</p>
        </Notice>
      </PageMain>
    );
  if (id && read.error && !campaign)
    return (
      <PageMain>
        <PageHeader title="Campaign" />
        <Notice tone="bad" title="This campaign could not be loaded">
          <p>{campaignProblem(read.error)}</p>
          <Button small className="mt-2" onClick={() => read.refetch()}>
            Try again
          </Button>
        </Notice>
      </PageMain>
    );

  const loading = !ready || (Boolean(id) && !campaign);
  const birthday = form.kind === "BIRTHDAY";
  const clock = `Days are on ${clockOf ? `${clockOf}’s` : "the restaurant’s"} clock (${timeZone.replaceAll("_", " ")}).`;
  return (
    <PageMain>
      <PageHeader
        title={title}
        sub={
          id
            ? "Points already given stay with the members"
            : "Extra points on top of what the program gives"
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
          {busy ? "Saving…" : "Save campaign"}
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
              ? "Saved. Orders from now on follow the new terms."
              : "Saved. The sentence on this page says when it gives points."}
          </p>
        </Notice>
      ) : null}
      {problem ? (
        <Notice tone="bad" title="The campaign was not saved">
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
      {campaign?.archivedAt ? (
        <Notice tone="warn" quiet title="This campaign is archived">
          <p>
            It gives no points. Bring it back from “Show archived campaigns” on
            Rewards and promos.
          </p>
        </Notice>
      ) : null}

      <fieldset
        disabled={loading || busy}
        className="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-[clamp(14px,1.8vw,20px)] border-0 p-0 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"
      >
        <div className="grid min-w-0 gap-[clamp(14px,1.8vw,20px)]">
          <Card aria-labelledby="campaign-what">
            <CardHead id="campaign-what" title="The campaign" />
            <div className="grid gap-4 px-4 pb-4">
              <div className="grid gap-1.5">
                <Pick
                  label="Kind"
                  value={form.kind}
                  onChange={(next) => set("kind", next)}
                  options={campaignKinds}
                />
                <p className="text-mut text-[13px]">{kindNotes[form.kind]}</p>
              </div>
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
                {form.kind === "MULTIPLIER" ? (
                  <Field
                    label="Points are multiplied by"
                    hint="Above 1, at most 10."
                    error={errors.multiplier}
                  >
                    {(props) => (
                      <Input
                        {...props}
                        inputMode="decimal"
                        value={form.multiplier}
                        onChange={(event) =>
                          set("multiplier", event.target.value)
                        }
                      />
                    )}
                  </Field>
                ) : (
                  <Field
                    label={
                      form.kind === "ITEM_BONUS"
                        ? "Extra points for each item"
                        : birthday
                          ? "Points on their birthday"
                          : "Extra points"
                    }
                    error={errors.bonusPoints}
                  >
                    {(props) => (
                      <Input
                        {...props}
                        inputMode="numeric"
                        value={form.bonusPoints}
                        onChange={(event) =>
                          set("bonusPoints", event.target.value)
                        }
                      />
                    )}
                  </Field>
                )}
              </div>
              {form.kind === "ITEM_BONUS" ? (
                <fieldset
                  className="m-0 min-w-0 border-0 p-0"
                  aria-describedby={
                    errors.menuItemIds ? "campaign-items-error" : undefined
                  }
                >
                  <legend className="p-0 text-[13px] font-bold">
                    Items that earn the bonus
                  </legend>
                  {setting.menuLoading ? (
                    <p className="text-mut text-sm">Loading the menu…</p>
                  ) : setting.items.length === 0 ? (
                    <p className="text-mut text-sm">
                      The menu has no items yet.
                    </p>
                  ) : (
                    <div className="grid max-h-[260px] grid-cols-[repeat(auto-fill,minmax(min(200px,100%),1fr))] gap-x-6 overflow-y-auto">
                      {setting.items.map((item) => (
                        <Check
                          key={item.id}
                          label={item.name ?? "Item"}
                          checked={form.menuItemIds.includes(item.id ?? "")}
                          onChange={(event) =>
                            set(
                              "menuItemIds",
                              toggled(
                                form.menuItemIds,
                                item.id ?? "",
                                event.target.checked,
                              ),
                            )
                          }
                        />
                      ))}
                    </div>
                  )}
                  {errors.menuItemIds ? (
                    <p
                      id="campaign-items-error"
                      className="text-badtx text-[13px] font-semibold"
                    >
                      {errors.menuItemIds}
                    </p>
                  ) : null}
                </fieldset>
              ) : null}
            </div>
          </Card>

          <Card aria-labelledby="campaign-when">
            <CardHead
              id="campaign-when"
              title="When and for whom"
              sub="Leave a limit empty and it does not apply."
            />
            <div className="grid gap-4 px-4 pb-4">
              {birthday ? null : (
                <fieldset className="m-0 min-w-0 border-0 p-0">
                  <legend className="p-0 text-[13px] font-bold">Days</legend>
                  <div className="flex flex-wrap gap-x-5">
                    {days.map((day) => (
                      <Check
                        key={day.value}
                        label={day.short}
                        checked={form.daysOfWeek.includes(day.value)}
                        onChange={(event) =>
                          set(
                            "daysOfWeek",
                            toggled(
                              form.daysOfWeek,
                              day.value,
                              event.target.checked,
                            ),
                          )
                        }
                      />
                    ))}
                  </div>
                  <p className="text-mut text-[13px]">
                    Tick none and it runs every day. A day is the day at the
                    location the order is placed with.
                  </p>
                </fieldset>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Smallest tier"
                  hint="Members of this tier and above get it."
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
                <span className="hidden sm:block" />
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
              {birthday ? null : (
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
              )}
            </div>
          </Card>
        </div>

        <div className="grid min-w-0 gap-[clamp(14px,1.8vw,20px)]">
          <Card aria-labelledby="campaign-summary">
            <CardHead id="campaign-summary" title="In one sentence" />
            <div className="grid gap-3 px-4 pb-4">
              <p className="text-[15px]" aria-live="polite">
                {checked.request
                  ? campaignSentence(checked.request, {
                      timeZone,
                      itemName: words.itemName,
                      locationName: words.locationName,
                      tierName: (tierId) =>
                        tiers.find((tier) => tier.id === tierId)?.name,
                    })
                  : "Fill in the campaign to see what members will get."}
              </p>
              <Check
                label="Running (untick to pause it)"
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
