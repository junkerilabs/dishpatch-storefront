"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ifMatch } from "@/api/etag";
import {
  changeAutomaticEmail,
  getListAutomaticEmailsQueryKey,
  useListAutomaticEmails,
} from "@/api/generated/endpoints/automatic-email-controller/automatic-email-controller";
import type { AutomaticEmailResponse } from "@/api/generated/model";
import { linkClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { type Column, DataTable } from "@/components/admin/data-table";
import { Notice } from "@/components/admin/notice";
import { Switch } from "@/components/admin/switch";
import { versionTag } from "../menu/menu-rules";
import {
  automatedCampaigns,
  type CampaignAbout,
  campaignProblem,
  checkForm,
  formOf,
  type OfferWords,
  offerLine,
  salesLine,
} from "./campaign-rules";

/** What stops the emails for everybody, and whether anybody can get them. */
export function Subscribers({
  readers,
  guestEmailsOff,
}: {
  readers: number | undefined;
  guestEmailsOff: boolean | undefined;
}) {
  return (
    <>
      {guestEmailsOff ? (
        <Notice tone="warn" title="Emails to guests are off">
          <p>
            Turn them on in{" "}
            <Link href="/admin/settings" className={linkClass}>
              Settings
            </Link>{" "}
            to send campaigns.
          </p>
        </Notice>
      ) : null}
      {readers === 0 ? (
        <Notice tone="info" quiet>
          <p>
            No subscribers yet. Guests sign up at checkout or in their account.
          </p>
        </Notice>
      ) : null}
    </>
  );
}

type Row = { about: CampaignAbout; email: AutomaticEmailResponse };

/** On "Rewards and promos": the emails that go out by themselves, for owners. */
export function AutomatedCampaigns({ words }: { words: OfferWords }) {
  const queries = useQueryClient();
  const router = useRouter();
  const list = useListAutomaticEmails();
  const overview = list.data?.data;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [said, setSaid] = useState("");

  async function turn({ about, email }: Row, on: boolean) {
    setProblem(undefined);
    const checked = checkForm(about.kind, { ...formOf(email), enabled: on });
    // Something is still to be chosen: that is on the campaign's own page.
    if (!checked.request)
      return router.push(`/admin/promos/automated/${about.slug}?on=1`);
    setBusy(true);
    try {
      await changeAutomaticEmail(
        about.kind,
        checked.request,
        ifMatch(versionTag(email)),
      );
      setSaid(`${about.title} is ${on ? "on" : "off"}.`);
    } catch (error) {
      setProblem(campaignProblem(error));
    } finally {
      await queries.invalidateQueries({
        queryKey: getListAutomaticEmailsQueryKey(),
      });
      setBusy(false);
    }
  }

  const rows = overview
    ? automatedCampaigns.flatMap((about): Row[] => {
        const email = overview.emails?.find((one) => one.kind === about.kind);
        return email ? [{ about, email }] : [];
      })
    : undefined;
  const readers = overview?.readers;

  const columns: Column<Row>[] = [
    {
      id: "campaign",
      header: "Campaign",
      cell: ({ about, email }) => (
        <div className="min-w-0">
          <Link
            href={`/admin/promos/automated/${about.slug}`}
            className="font-bold underline underline-offset-[3px]"
          >
            {about.title}
          </Link>
          <p className="text-mut text-[13px] font-normal">
            {about.who(email.afterCount ?? 1)}
          </p>
        </div>
      ),
    },
    {
      id: "offer",
      header: "Offer",
      cell: ({ email }) => (
        <div className="min-w-0">
          <p>{offerLine(email, words)}</p>
          {email.dishGone ? (
            <p className="text-bad text-[13px]">Item is off the menu</p>
          ) : null}
        </div>
      ),
    },
    {
      id: "sent",
      header: "Sent",
      numeric: true,
      cell: ({ email }) => (email.sent ?? 0).toLocaleString("en-US"),
    },
    {
      id: "used",
      header: "Redeemed",
      numeric: true,
      cell: ({ email }) => (email.codesUsed ?? 0).toLocaleString("en-US"),
    },
    {
      id: "sales",
      header: "Sales",
      numeric: true,
      cell: ({ email }) => salesLine(email),
    },
    {
      id: "on",
      header: "On",
      cell: (row) => (
        <Switch
          label={row.about.title}
          checked={row.email.enabled ?? false}
          disabled={busy}
          onClick={() => void turn(row, !row.email.enabled)}
        />
      ),
    },
    {
      id: "actions",
      header: "Actions",
      hiddenHeader: true,
      cell: ({ about }) => (
        <Link
          href={`/admin/promos/automated/${about.slug}`}
          className={linkClass}
        >
          Edit<span className="sr-only"> {about.title}</span>
        </Link>
      ),
    },
  ];

  return (
    <Card aria-labelledby="automated-campaigns">
      <CardHead
        id="automated-campaigns"
        title="Automated campaigns"
        sub={
          readers
            ? `${readers.toLocaleString("en-US")} email ${readers === 1 ? "subscriber" : "subscribers"}`
            : undefined
        }
      />
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
      <div className="grid gap-3 px-4 pb-3 empty:hidden">
        <Subscribers
          readers={readers}
          guestEmailsOff={overview?.guestEmailsOff}
        />
        {problem ? (
          <Notice tone="bad" title="That did not work">
            <p>{problem}</p>
          </Notice>
        ) : null}
      </div>
      <DataTable
        label="Automated campaigns"
        columns={columns}
        rows={rows}
        rowKey={({ about }) => about.kind}
        loading={list.isPending}
        error={list.error ?? undefined}
        onRetry={() => list.refetch()}
        empty="No campaigns."
      />
    </Card>
  );
}
