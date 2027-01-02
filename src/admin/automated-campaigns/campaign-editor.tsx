"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ifMatch } from "@/api/etag";
import {
  changeAutomaticEmail,
  getListAutomaticEmailsQueryKey,
  previewAutomaticEmail,
  sendAutomaticEmailTest,
  useListAutomaticEmails,
} from "@/api/generated/endpoints/automatic-email-controller/automatic-email-controller";
import type { EmailPreviewResponse } from "@/api/generated/model";
import { useSession } from "@/api/session";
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
import { ProblemNotice } from "@/components/admin/problem-notice";
import { StatBand } from "@/components/admin/stat-band";
import { Switch } from "@/components/admin/switch";
import { versionTag } from "../menu/menu-rules";
import { operatorOf } from "../permissions";
import { isEditConflict } from "../problems";
import { usePromoSetting } from "../promos/use-promo-setting";
import { useUnsavedChanges } from "../use-unsaved-changes";
import { Subscribers } from "./automated-campaigns";
import {
  automatedCampaigns,
  type CampaignForm,
  campaignProblem,
  checkForm,
  type FormErrors,
  formOf,
  offers,
  salesLine,
} from "./campaign-rules";

/** The preview waits until the owner stops typing. */
export const previewSettleMs = 500;

/** One automated campaign: when it goes, what it gives, its words and how it looks. */
export function CampaignEditor({ slug }: { slug: string }) {
  const about = automatedCampaigns.find((one) => one.slug === slug);
  const { owner, signedIn, items, menuLoading } = usePromoSetting();
  const session = useSession();
  const operator =
    session.status === "signedIn" && operatorOf(session.profile) !== undefined;
  const queries = useQueryClient();
  const list = useListAutomaticEmails({ query: { enabled: owner } });
  const overview = list.data?.data;
  const email = overview?.emails?.find((one) => one.kind === about?.kind);
  // The switch on the list leads here when something is still to be chosen.
  const switchOn = useSearchParams().get("on") === "1";

  const [typed, setTyped] = useState<CampaignForm>();
  const [errors, setErrors] = useState<FormErrors>({});
  const [problem, setProblem] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState<"save" | "test">();
  const [done, setDone] = useState<string>();

  const start = email ? formOf(email) : undefined;
  const form =
    typed ??
    (start && switchOn && !start.enabled ? { ...start, enabled: true } : start);
  const dirty =
    form !== undefined && JSON.stringify(form) !== JSON.stringify(start);
  useUnsavedChanges(typed !== undefined && dirty);

  const checked = about && form ? checkForm(about.kind, form) : undefined;
  const preview = usePreview(
    about?.kind,
    checked?.request && JSON.stringify(checked.request),
  );

  if (!about || (signedIn && !owner))
    return (
      <PageMain>
        <PageHeader title="Automated campaigns" />
        <Notice tone="info" title="Only owners can edit campaigns">
          <p>Ask an owner to change one.</p>
        </Notice>
      </PageMain>
    );
  const kind = about.kind;

  const set = <K extends keyof CampaignForm>(
    field: K,
    value: CampaignForm[K],
  ) => {
    if (form) setTyped({ ...form, [field]: value });
    setErrors((before) => ({ ...before, [field]: undefined }));
    setDone(undefined);
  };
  const refresh = () =>
    queries.invalidateQueries({ queryKey: getListAutomaticEmailsQueryKey() });

  async function save() {
    setErrors(checked?.errors ?? {});
    setProblem(undefined);
    setDone(undefined);
    if (!checked?.request || !email) return;
    const { enabled } = checked.request;
    setBusy("save");
    try {
      await changeAutomaticEmail(
        kind,
        checked.request,
        ifMatch(versionTag(email)),
      );
      await refresh();
      setTyped(undefined);
      setConflict(false);
      setDone(enabled ? "Saved. Campaign is on." : "Saved. Campaign is off.");
    } catch (error) {
      if (isEditConflict(error)) setConflict(true);
      else setProblem(campaignProblem(error));
    } finally {
      setBusy(undefined);
    }
  }

  async function test() {
    setErrors(checked?.errors ?? {});
    setProblem(undefined);
    setDone(undefined);
    if (!checked?.request) return;
    setBusy("test");
    try {
      const { data } = await sendAutomaticEmailTest(kind, checked.request);
      setDone(`Test sent to ${data.sentTo}.`);
    } catch (error) {
      setProblem(campaignProblem(error));
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <PageMain>
      <PageHeader
        title={about.title}
        sub={about.who(Number(form?.afterCount) || (email?.afterCount ?? 1))}
      >
        {/* A test goes to the owner who asks, so an operator has none. */}
        {operator ? null : (
          <Button
            disabled={!form || busy !== undefined}
            busy={busy === "test"}
            onClick={() => void test()}
          >
            {busy === "test" ? "Sending…" : "Send me a test"}
          </Button>
        )}
        <Button
          variant="primary"
          disabled={!form || busy !== undefined}
          busy={busy === "save"}
          onClick={() => void save()}
        >
          {busy === "save" ? "Saving…" : "Save"}
        </Button>
      </PageHeader>
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link
          href="/admin/promos#automated-campaigns"
          className="font-semibold underline underline-offset-[3px]"
        >
          Automated campaigns
        </Link>
        <span className="text-mut"> / {about.title}</span>
      </nav>
      <div aria-live="polite">
        {done ? (
          <Notice tone="ok">
            <p>{done}</p>
          </Notice>
        ) : null}
      </div>
      {problem ? (
        <Notice tone="bad" title="That did not work">
          <p>{problem}</p>
        </Notice>
      ) : null}
      {conflict ? (
        <EditConflict
          loading={list.isFetching}
          onLoadNewer={async () => {
            await list.refetch();
            setConflict(false);
          }}
        />
      ) : null}
      {list.isError ? (
        <ProblemNotice
          title="Couldn’t load this campaign"
          error={list.error}
          onRetry={() => void list.refetch()}
        />
      ) : null}
      <Subscribers
        readers={overview?.readers}
        guestEmailsOff={overview?.guestEmailsOff}
      />
      {email?.dishGone ? (
        <Notice tone="warn">
          <p>This item is off the menu. Choose another.</p>
        </Notice>
      ) : null}

      {form && email ? (
        <>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-[clamp(14px,1.8vw,20px)] xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <fieldset
              disabled={busy !== undefined}
              className="m-0 grid min-w-0 gap-[clamp(14px,1.8vw,20px)] border-0 p-0"
            >
              <Card aria-labelledby="email-when">
                <CardHead id="email-when" title="Timing">
                  <span className="flex items-center gap-2 font-bold">
                    {form.enabled ? "On" : "Off"}
                    <Switch
                      label={`${about.title}: ${form.enabled ? "on" : "off"}`}
                      checked={form.enabled}
                      onClick={() => set("enabled", !form.enabled)}
                    />
                  </span>
                </CardHead>
                <div className="grid gap-4 px-4 pb-4">
                  {about.count?.picks ? (
                    <div className="grid gap-1.5">
                      <Pick
                        label={about.count.label}
                        value={form.afterCount}
                        onChange={(next) => set("afterCount", next)}
                        options={about.count.picks.map((days) => ({
                          value: String(days),
                          label: String(days),
                        }))}
                      />
                    </div>
                  ) : about.count ? (
                    <Field
                      label={about.count.label}
                      error={errors.afterCount}
                      className="max-w-sm"
                    >
                      {(props) => (
                        <Input
                          {...props}
                          inputMode="numeric"
                          maxLength={2}
                          value={form.afterCount}
                          onChange={(event) =>
                            set("afterCount", event.target.value)
                          }
                        />
                      )}
                    </Field>
                  ) : (
                    <p>{about.who(1)}</p>
                  )}
                  {kind === "WIN_BACK" ? (
                    <div>
                      <Check
                        label="Include guests from the last 6 months"
                        checked={form.includePast}
                        onChange={(event) =>
                          set("includePast", event.target.checked)
                        }
                      />
                      <p className="text-mut text-[13px]">Up to 50 a day.</p>
                    </div>
                  ) : null}
                </div>
              </Card>

              <Card aria-labelledby="email-offer">
                <CardHead id="email-offer" title="Offer" />
                <div className="grid gap-4 px-4 pb-4">
                  <Pick
                    label="Type"
                    value={form.offer}
                    onChange={(next) => set("offer", next)}
                    error={errors.offer}
                    options={offers.filter(
                      (one) => one.value !== "NONE" || about.mayBeWords,
                    )}
                  />
                  {form.offer === "NONE" ? null : (
                    <div className="grid items-start gap-4 sm:grid-cols-2">
                      {form.offer === "PERCENT_OFF" ? (
                        <Field label="Percent off" error={errors.percentOff}>
                          {(props) => (
                            <Input
                              {...props}
                              inputMode="decimal"
                              maxLength={6}
                              value={form.percentOff}
                              onChange={(event) =>
                                set("percentOff", event.target.value)
                              }
                            />
                          )}
                        </Field>
                      ) : null}
                      {form.offer === "AMOUNT_OFF" ||
                      form.offer === "SPEND_AND_SAVE" ? (
                        <Field label="Amount off" error={errors.amountOff}>
                          {(props) => (
                            <Input
                              {...props}
                              inputMode="decimal"
                              placeholder="5.00"
                              maxLength={8}
                              value={form.amountOff}
                              onChange={(event) =>
                                set("amountOff", event.target.value)
                              }
                            />
                          )}
                        </Field>
                      ) : null}
                      {form.offer === "FREE_DISH" ? (
                        <Field label="Item" error={errors.freeItemId}>
                          {(props) => (
                            <Select
                              {...props}
                              value={form.freeItemId}
                              onChange={(event) =>
                                set("freeItemId", event.target.value)
                              }
                            >
                              <option value="">
                                {menuLoading
                                  ? "Loading the menu…"
                                  : "Choose an item"}
                              </option>
                              {items.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.name}
                                </option>
                              ))}
                            </Select>
                          )}
                        </Field>
                      ) : null}
                      {form.offer === "AMOUNT_OFF" ? null : (
                        <Field
                          label={
                            form.offer === "SPEND_AND_SAVE"
                              ? "Minimum spend"
                              : "Minimum order (optional)"
                          }
                          error={errors.minimumOrder}
                        >
                          {(props) => (
                            <Input
                              {...props}
                              inputMode="decimal"
                              maxLength={8}
                              value={form.minimumOrder}
                              onChange={(event) =>
                                set("minimumOrder", event.target.value)
                              }
                            />
                          )}
                        </Field>
                      )}
                      <Field
                        label={
                          kind === "BIRTHDAY"
                            ? "Days valid after birthday"
                            : "Days valid"
                        }
                        error={errors.validDays}
                      >
                        {(props) => (
                          <Input
                            {...props}
                            inputMode="numeric"
                            maxLength={3}
                            value={form.validDays}
                            onChange={(event) =>
                              set("validDays", event.target.value)
                            }
                          />
                        )}
                      </Field>
                    </div>
                  )}
                  {form.offer === "NONE" ? null : (
                    <Check
                      label="Remind guests 3 days before it expires"
                      checked={form.remind}
                      onChange={(event) => set("remind", event.target.checked)}
                    />
                  )}
                </div>
              </Card>

              <Card aria-labelledby="email-words">
                <CardHead id="email-words" title="Content" />
                <div className="grid gap-4 px-4 pb-4">
                  <Field label="Subject" error={errors.subject}>
                    {(props) => (
                      <Input
                        {...props}
                        maxLength={150}
                        value={form.subject}
                        onChange={(event) => set("subject", event.target.value)}
                      />
                    )}
                  </Field>
                  <Field label="Message" error={errors.message}>
                    {(props) => (
                      <Textarea
                        {...props}
                        rows={5}
                        maxLength={1000}
                        value={form.message}
                        onChange={(event) => set("message", event.target.value)}
                      />
                    )}
                  </Field>
                </div>
              </Card>
            </fieldset>

            <Card
              aria-labelledby="email-preview"
              className="xl:sticky xl:top-4"
            >
              <CardHead
                id="email-preview"
                title="Preview"
                sub={
                  preview.email
                    ? `From ${preview.email.from} · ${preview.email.subject}`
                    : undefined
                }
              />
              <div className="px-4 pb-4">
                {preview.problem ? (
                  <Notice tone="warn" quiet>
                    <p>{preview.problem}</p>
                  </Notice>
                ) : null}
                {preview.email ? (
                  <iframe
                    title={`Preview of ${about.title}`}
                    // No scripts, no links that leave, and nothing of ours in reach.
                    sandbox=""
                    srcDoc={preview.email.html}
                    className="border-line block h-[720px] w-full rounded-md border bg-white"
                  />
                ) : preview.problem ? null : (
                  <p className="text-mut">
                    {checked?.request
                      ? "Loading the preview…"
                      : "Complete the form to see a preview."}
                  </p>
                )}
              </div>
            </Card>
          </div>
          <StatBand
            label="Results"
            stats={[
              {
                label: "Sent",
                value: (email.sent ?? 0).toLocaleString("en-US"),
              },
              {
                label: "Redeemed",
                value: (email.codesUsed ?? 0).toLocaleString("en-US"),
              },
              {
                label: "Sales",
                value: salesLine(email),
              },
            ]}
          />
        </>
      ) : list.isError ? null : (
        <p role="status" className="text-mut">
          Loading…
        </p>
      )}
    </PageMain>
  );
}

/** The email as a guest would get it, made by the backend from the form. */
function usePreview(kind: string | undefined, request: string | undefined) {
  const [email, setEmail] = useState<EmailPreviewResponse>();
  const [problem, setProblem] = useState<string>();
  useEffect(() => {
    if (!kind || !request) return;
    let current = true;
    const wait = setTimeout(async () => {
      try {
        const { data } = await previewAutomaticEmail(
          kind as Parameters<typeof previewAutomaticEmail>[0],
          JSON.parse(request),
        );
        if (!current) return;
        setEmail(data);
        setProblem(undefined);
      } catch (error) {
        if (current) setProblem(campaignProblem(error));
      }
    }, previewSettleMs);
    return () => {
      current = false;
      clearTimeout(wait);
    };
  }, [kind, request]);
  return { email, problem };
}
