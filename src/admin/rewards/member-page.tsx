"use client";

import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { ifMatch } from "@/api/etag";
import {
  adjustLoyaltyPoints,
  clearLoyaltyTierOverride,
  getListLoyaltyMemberTransactionsQueryKey,
  listLoyaltyMemberTransactions,
  setLoyaltyTierOverride,
  useGetLoyaltyMember,
} from "@/api/generated/endpoints/loyalty-member-admin-controller/loyalty-member-admin-controller";
import { useListLoyaltyTiers } from "@/api/generated/endpoints/loyalty-tier-controller/loyalty-tier-controller";
import type { MemberDetail } from "@/api/generated/model";
import { Button, linkClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Field, Input, Select, Textarea } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { Pick } from "@/components/admin/pick";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { versionTag } from "../menu/menu-rules";
import { isEditConflict } from "../problems";
import { usePromoSetting } from "../promos/use-promo-setting";
import {
  type AdjustErrors,
  type AdjustForm,
  checkAdjustment,
  checkOverride,
  dayWords,
  emptyAdjust,
  firstName,
  ledgerWords,
  managerLimitWords,
  memberProblem,
  NO_NAME,
  type OverrideErrors,
  type OverrideForm,
  overrideFormOf,
  pointsWords,
  signed,
  standingLine,
  WAITS_DAYS,
  waitsForOwner,
} from "./member-rules";

const loyaltyKeys = ({ queryKey }: { queryKey: readonly unknown[] }) =>
  typeof queryKey[0] === "string" && queryKey[0].startsWith("/api/v1/loyalty");

/** One rewards member: their standing, their history, and their points. */
export function MemberPage({ userId }: { userId: string }) {
  const { owner, signedIn, ready, timeZone } = usePromoSetting({
    menu: false,
  });
  const [now] = useState(() => new Date());
  const enabled = ready && signedIn;
  const read = useGetLoyaltyMember(userId, { query: { enabled } });
  const member = read.data?.data;
  const [tiering, setTiering] = useState(false);
  const [said, setSaid] = useState<string>();

  const crumbs = (name: string) => (
    <nav aria-label="Breadcrumb" className="text-sm">
      <Link
        href="/admin/promos"
        className="font-semibold underline underline-offset-[3px]"
      >
        Rewards and promos
      </Link>
      <span className="text-mut"> / </span>
      <Link
        href="/admin/promos/members"
        className="font-semibold underline underline-offset-[3px]"
      >
        Members
      </Link>
      <span className="text-mut"> / {name}</span>
    </nav>
  );

  if (read.error && !member)
    return (
      <PageMain>
        <PageHeader title="Member" />
        {crumbs("Member")}
        <Notice tone="bad" title="This member could not be loaded">
          <p>{memberProblem(read.error)}</p>
          <Button small className="mt-2" onClick={() => read.refetch()}>
            Try again
          </Button>
        </Notice>
      </PageMain>
    );
  if (!member)
    return (
      <PageMain>
        <PageHeader title="Member" />
        {crumbs("Member")}
        <p className="text-mut" aria-busy>
          Loading the member…
        </p>
      </PageMain>
    );

  const name = member.name || NO_NAME;
  const standing = member.standing;
  const held = member.tierOverride?.inForce ? member.tierOverride : undefined;
  return (
    <PageMain>
      <PageHeader title={name} sub={standingLine(member, timeZone, now)}>
        {owner ? (
          <Button onClick={() => setTiering(true)}>
            {held ? "Change their tier" : "Put in a tier"}
          </Button>
        ) : null}
      </PageHeader>
      {crumbs(name)}
      {said ? (
        <Notice tone="ok">
          <p>{said}</p>
        </Notice>
      ) : null}
      {member.accountActive === false ? (
        <Notice tone="warn" quiet title="This guest’s account is switched off">
          <p>They cannot sign in, so they cannot earn or spend points.</p>
        </Notice>
      ) : null}

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-[clamp(14px,1.8vw,20px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="grid min-w-0 gap-[clamp(14px,1.8vw,20px)]">
          <Card aria-labelledby="member-points" className="p-4">
            <h2 id="member-points" className="sr-only">
              Their points
            </h2>
            <dl className="m-0 grid grid-cols-2 gap-2.5">
              <div className="bg-soft rounded-md px-3.5 py-3">
                <dt className="text-mut text-xs font-bold tracking-[0.1em] uppercase">
                  Balance
                </dt>
                <dd className="m-0 text-xl font-extrabold tabular-nums">
                  {pointsWords(standing?.balance)}
                </dd>
              </div>
              <div className="bg-soft rounded-md px-3.5 py-3">
                <dt className="text-mut text-xs font-bold tracking-[0.1em] uppercase">
                  Earned in all
                </dt>
                <dd className="m-0 text-xl font-extrabold tabular-nums">
                  {(standing?.lifetimePoints ?? 0).toLocaleString("en-US")}
                </dd>
              </div>
            </dl>
            <p className="text-mut mt-3 text-sm [overflow-wrap:anywhere]">
              {[
                member.email,
                standing?.pointsOwed
                  ? `owes ${pointsWords(standing.pointsOwed)}, taken from the next points earned`
                  : "",
                standing?.expiresAt
                  ? `points expire ${dayWords(standing.expiresAt, timeZone, now)} without an order`
                  : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </Card>
          <Adjust
            key={member.version}
            member={member}
            owner={owner}
            onDone={setSaid}
          />
        </div>
        <History userId={userId} timeZone={timeZone} now={now} />
      </div>

      {tiering ? (
        <TierDialog
          member={member}
          timeZone={timeZone}
          now={now}
          onClose={() => setTiering(false)}
          onSaved={(text) => {
            setTiering(false);
            setSaid(text);
          }}
        />
      ) : null}
    </PageMain>
  );
}

/** Add or take points. Over a manager's limit, it waits for an owner. */
function Adjust({
  member,
  owner,
  onDone,
}: {
  member: MemberDetail;
  owner: boolean;
  onDone: (text: string | undefined) => void;
}) {
  const queries = useQueryClient();
  const [form, setForm] = useState<AdjustForm>(emptyAdjust);
  const [errors, setErrors] = useState<AdjustErrors>({});
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof AdjustForm>(field: K, value: AdjustForm[K]) =>
    setForm({ ...form, [field]: value });
  const balance = member.standing?.balance ?? 0;
  const checked = checkAdjustment(form, balance);
  const typed = Number(form.points.trim().replaceAll(",", ""));
  const waits = Number.isFinite(typed) && waitsForOwner(typed, owner);
  const who = firstName(member.name);

  async function send() {
    setErrors(checked.errors);
    setProblem(undefined);
    onDone(undefined);
    if (!checked.request) return;
    setBusy(true);
    try {
      const { status, data } = await adjustLoyaltyPoints(
        member.userId ?? "",
        checked.request,
      );
      const moved = pointsWords(Math.abs(checked.request.points));
      // 202: the backend holds it for an owner, whatever this screen guessed.
      onDone(
        status === 202 || "requestedAt" in data
          ? `Sent for approval. ${moved} wait for an owner; ${who ? `${who}’s` : "the member’s"} balance does not change until one approves. It lapses after ${WAITS_DAYS} days.`
          : checked.request.points > 0
            ? `${moved} added. ${who ?? "The member"} can read the reason in their points history.`
            : `${moved} taken. ${who ?? "The member"} can read the reason in their points history.`,
      );
      setForm(emptyAdjust);
      await queries.invalidateQueries({ predicate: loyaltyKeys });
    } catch (error) {
      setProblem(memberProblem(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card aria-labelledby="member-adjust">
      <CardHead id="member-adjust" title="Add or take points" />
      <form
        noValidate
        className="grid gap-4 px-4 pb-4"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <Pick
          label="Add or take"
          value={form.way}
          onChange={(way) => set("way", way)}
          options={[
            { value: "add", label: "Add points" },
            { value: "take", label: "Take points" },
          ]}
        />
        <Field label="Points" error={errors.points}>
          {(props) => (
            <Input
              {...props}
              inputMode="numeric"
              className="max-w-[160px]"
              value={form.points}
              onChange={(event) => set("points", event.target.value)}
            />
          )}
        </Field>
        <Field
          label="Reason the guest reads in their points history"
          error={errors.reason}
        >
          {(props) => (
            <Input
              {...props}
              maxLength={255}
              value={form.reason}
              onChange={(event) => set("reason", event.target.value)}
            />
          )}
        </Field>
        <Field label="Private note, staff only (optional)" error={errors.note}>
          {(props) => (
            <Textarea
              {...props}
              rows={2}
              maxLength={1000}
              value={form.note}
              onChange={(event) => set("note", event.target.value)}
            />
          )}
        </Field>
        {owner ? null : (
          <Notice tone={waits ? "warn" : "info"} quiet>
            <p aria-live="polite">
              {managerLimitWords(waits ? typed : undefined, member.name)}
            </p>
          </Notice>
        )}
        {problem ? (
          <Notice tone="bad" title="The points were not changed">
            <p>{problem}</p>
          </Notice>
        ) : null}
        <p>
          <Button type="submit" variant="primary" busy={busy}>
            {busy
              ? "Sending…"
              : waits
                ? "Send for approval"
                : form.way === "take"
                  ? "Take points"
                  : "Add points"}
          </Button>
        </p>
      </form>
    </Card>
  );
}

/** The member's points history, newest first. */
function History({
  userId,
  timeZone,
  now,
}: {
  userId: string;
  timeZone: string;
  now: Date;
}) {
  const pages = useInfiniteQuery({
    queryKey: [
      ...getListLoyaltyMemberTransactionsQueryKey(userId, { size: 20 }),
      "pages",
    ],
    queryFn: ({ pageParam, signal }) =>
      listLoyaltyMemberTransactions(
        userId,
        { size: 20, cursor: pageParam },
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.data.nextCursor || undefined,
  });
  const lines = pages.data?.pages.flatMap(
    (page) => page.data.transactions ?? [],
  );
  return (
    <Card aria-labelledby="member-history" className="min-w-0">
      <CardHead id="member-history" title="Points history" />
      {pages.isError && !lines ? (
        <div className="px-4 pb-4">
          <ProblemNotice error={pages.error} onRetry={() => pages.refetch()} />
        </div>
      ) : !lines ? (
        <p className="text-mut px-4 pb-4" aria-busy>
          Loading the history…
        </p>
      ) : lines.length === 0 ? (
        <p className="text-ink2 px-4 pb-4 text-sm">
          Nothing yet. Points show here as they are earned, spent or changed.
        </p>
      ) : (
        <>
          <ul className="divide-line border-line m-0 list-none divide-y border-t p-0">
            {lines.map((line) => (
              <li
                key={line.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 px-4 py-2.5"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="text-mut">
                    {dayWords(line.createdAt, timeZone, now)} ·{" "}
                  </span>
                  {line.orderId && line.type === "EARN" ? (
                    <Link
                      href={`/admin/orders/${line.orderId}`}
                      className={linkClass}
                    >
                      {ledgerWords(line)}
                    </Link>
                  ) : (
                    ledgerWords(line)
                  )}
                  {line.internalNote ? (
                    <span className="text-mut block text-sm">
                      Staff note: {line.internalNote}
                    </span>
                  ) : null}
                </span>
                <span className="font-bold tabular-nums">
                  {signed(line.points)}
                  <span className="sr-only"> points</span>
                </span>
              </li>
            ))}
          </ul>
          {pages.hasNextPage ? (
            <p className="border-line border-t px-4 py-3">
              <Button
                small
                busy={pages.isFetchingNextPage}
                onClick={() => void pages.fetchNextPage()}
              >
                {pages.isFetchingNextPage ? "Loading…" : "Show more history"}
              </Button>
            </p>
          ) : null}
        </>
      )}
    </Card>
  );
}

/** An owner puts the member in a tier, whatever their points reach. */
function TierDialog({
  member,
  timeZone,
  now,
  onClose,
  onSaved,
}: {
  member: MemberDetail;
  timeZone: string;
  now: Date;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const queries = useQueryClient();
  const tiers =
    useListLoyaltyTiers({ size: 50 }).data?.data.content?.filter(
      (tier) => tier.active !== false,
    ) ?? [];
  const held = member.tierOverride?.inForce ? member.tierOverride : undefined;
  const [form, setForm] = useState<OverrideForm>(() =>
    overrideFormOf(member, timeZone),
  );
  const [errors, setErrors] = useState<OverrideErrors>({});
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof OverrideForm>(
    field: K,
    value: OverrideForm[K],
  ) => setForm({ ...form, [field]: value });
  const who = firstName(member.name) ?? "The member";
  const userId = member.userId ?? "";

  async function run(change: () => Promise<unknown>, text: string) {
    setProblem(undefined);
    setBusy(true);
    try {
      await change();
      await queries.invalidateQueries({ predicate: loyaltyKeys });
      onSaved(text);
    } catch (error) {
      setProblem(
        isEditConflict(error)
          ? "Their standing changed after you opened this. Close this, check it, and try again."
          : memberProblem(error),
      );
      if (isEditConflict(error))
        await queries.invalidateQueries({ predicate: loyaltyKeys });
    } finally {
      setBusy(false);
    }
  }

  function save() {
    const checked = checkOverride(form, timeZone, now);
    setErrors(checked.errors);
    const request = checked.request;
    if (!request) return;
    const tier = tiers.find(({ id }) => id === request.tierId)?.name ?? "tier";
    void run(
      () =>
        setLoyaltyTierOverride(userId, request, ifMatch(versionTag(member))),
      `${who} is ${tier} ${request.until ? `until ${dayWords(request.until, timeZone, now)}` : "until cleared"}.`,
    );
  }

  return (
    <ConfirmDialog
      open
      title={held ? `Change ${who}’s tier` : `Put ${who} in a tier`}
      action="Save tier"
      busyAction="Saving…"
      variant="primary"
      busy={busy}
      onConfirm={save}
      onClose={onClose}
      fields={
        <div className="grid gap-4">
          <Field label="Tier" error={errors.tierId}>
            {(props) => (
              <Select
                {...props}
                value={form.tierId}
                onChange={(event) => set("tierId", event.target.value)}
              >
                <option value="">Choose a tier</option>
                {tiers.map((tier) => (
                  <option key={tier.id} value={tier.id}>
                    {tier.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Pick
            label="They keep it"
            value={form.until}
            onChange={(until) => set("until", until)}
            options={[
              { value: "cleared", label: "Until cleared" },
              { value: "date", label: "Until a date" },
            ]}
          />
          {form.until === "date" ? (
            <Field
              label="Last day"
              hint="On the restaurant’s clock. The day after, their points decide the tier again."
              error={errors.date}
            >
              {(props) => (
                <Input
                  {...props}
                  type="date"
                  value={form.date}
                  onChange={(event) => set("date", event.target.value)}
                />
              )}
            </Field>
          ) : null}
          <Field label="Why (staff only, optional)" error={errors.note}>
            {(props) => (
              <Input
                {...props}
                maxLength={255}
                value={form.note}
                onChange={(event) => set("note", event.target.value)}
              />
            )}
          </Field>
          {problem ? (
            <Notice tone="bad" title="The tier was not changed">
              <p>{problem}</p>
            </Notice>
          ) : null}
          {held ? (
            <p className="border-line border-t pt-3 text-sm">
              <Button
                small
                disabled={busy}
                onClick={() =>
                  void run(
                    () =>
                      clearLoyaltyTierOverride(
                        userId,
                        form.note.trim() ? { note: form.note.trim() } : {},
                        ifMatch(versionTag(member)),
                      ),
                    `Cleared. ${who} is back in the tier their points reach.`,
                  )
                }
              >
                Clear
              </Button>
              <span className="text-mut">
                {" "}
                returns {who} to the tier their points reach.
              </span>
            </p>
          ) : null}
        </div>
      }
    >
      <p>
        A tier set here holds whatever their points reach, until it is cleared
        or its last day passes.
      </p>
    </ConfirmDialog>
  );
}
