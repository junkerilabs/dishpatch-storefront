"use client";

import { useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ifMatch } from "@/api/etag";
import {
  archiveLoyaltyCampaign,
  restoreLoyaltyCampaign,
  useListLoyaltyCampaigns,
} from "@/api/generated/endpoints/loyalty-campaign-controller/loyalty-campaign-controller";
import type { CampaignResponse } from "@/api/generated/model";
import { buttonClass, LinkButton, linkClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { versionTag } from "../menu/menu-rules";
import {
  type CampaignWords,
  campaignGives,
  campaignProblem,
  campaignReach,
  campaignStatusWords,
  daysWords,
} from "./campaign-rules";

const loyaltyKeys = ({ queryKey }: { queryKey: readonly unknown[] }) =>
  typeof queryKey[0] === "string" && queryKey[0].startsWith("/api/v1/loyalty");

/** "2× points on Tuesdays": a campaign in a few words, for its row. */
function rowWords(campaign: CampaignResponse, words: CampaignWords) {
  const gives = campaignGives(
    {
      ...campaign,
      type: campaign.type ?? "MULTIPLIER",
      menuItemIds: campaign.menuItemIds ?? [],
      daysOfWeek: campaign.daysOfWeek ?? [],
      locationIds: campaign.locationIds ?? [],
    },
    words,
  );
  const when =
    campaign.type === "BIRTHDAY" ? "" : daysWords(campaign.daysOfWeek);
  return [gives, when].filter(Boolean).join(" ");
}

/**
 * The program's campaigns, under its rewards and tiers. Managers read them;
 * owners make, change, archive and bring them back.
 */
export function Campaigns({
  owner,
  ready,
  words,
}: {
  owner: boolean;
  ready: boolean;
  words: CampaignWords;
}) {
  const queries = useQueryClient();
  const [archived, setArchived] = useState(false);
  const list = useListLoyaltyCampaigns(
    { size: 50, ...(archived ? { status: ["ARCHIVED" as const] } : {}) },
    { query: { enabled: ready } },
  );
  const campaigns = list.data?.data.content;

  const [busy, setBusy] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [said, setSaid] = useState("");
  const [asking, setAsking] = useState<CampaignResponse>();
  const [askError, setAskError] = useState<string>();

  async function archiveAsked() {
    if (!asking) return;
    setBusy(asking.id);
    setAskError(undefined);
    try {
      await archiveLoyaltyCampaign(
        asking.id ?? "",
        ifMatch(versionTag(asking)),
      );
      setSaid(`${asking.name} is archived. It gives no more points.`);
      setAsking(undefined);
    } catch (error) {
      setAskError(campaignProblem(error));
    } finally {
      await queries.invalidateQueries({ predicate: loyaltyKeys });
      setBusy(undefined);
    }
  }

  async function bringBack(campaign: CampaignResponse) {
    setBusy(campaign.id);
    setProblem(undefined);
    try {
      await restoreLoyaltyCampaign(
        campaign.id ?? "",
        ifMatch(versionTag(campaign)),
      );
      setSaid(
        `${campaign.name} is back, paused. Open it and tick “Running” to start it.`,
      );
    } catch (error) {
      setProblem(campaignProblem(error));
    } finally {
      await queries.invalidateQueries({ predicate: loyaltyKeys });
      setBusy(undefined);
    }
  }

  return (
    <Card aria-labelledby="program-campaigns">
      <CardHead
        id="program-campaigns"
        title={archived ? "Archived points campaigns" : "Points campaigns"}
        sub="Extra points on top of what the program gives: on some days, for some items, on a first order or a birthday."
      >
        <span className="flex flex-wrap items-center gap-4 sm:flex-none">
          <LinkButton onClick={() => setArchived(!archived)}>
            {archived ? "Show current campaigns" : "Show archived campaigns"}
          </LinkButton>
          {owner && !archived ? (
            <Link
              href="/admin/promos/campaigns/new"
              className={buttonClass("outline", true)}
            >
              <PlusIcon aria-hidden="true" className="size-4" />
              Add campaign
            </Link>
          ) : null}
        </span>
      </CardHead>
      <div className="grid gap-3 px-4 pb-4">
        <p aria-live="polite" className={said ? "text-sm" : "sr-only"}>
          {said}
        </p>
        {problem ? (
          <Notice tone="bad" title="That did not work">
            <p>{problem}</p>
          </Notice>
        ) : null}
        {list.error ? (
          <ProblemNotice error={list.error} onRetry={() => list.refetch()} />
        ) : !campaigns ? (
          <p className="text-mut text-sm">Loading the campaigns…</p>
        ) : campaigns.length === 0 ? (
          <p className="text-mut text-sm">
            {archived
              ? "No campaign is archived."
              : "No campaigns yet. Members earn what the program and their tier give."}
          </p>
        ) : (
          <ul
            aria-label={archived ? "Archived campaigns" : "Campaigns"}
            className="divide-line border-line m-0 list-none divide-y border-t p-0"
          >
            {campaigns.map((campaign) => (
              <li
                key={campaign.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5"
              >
                <span className="min-w-0 flex-[1_1_240px]">
                  <span className="font-bold">{campaign.name}</span>
                  {campaign.status ? (
                    <>
                      <span className="text-mut"> · </span>
                      <Chip
                        tone={
                          campaign.status === "ACTIVE"
                            ? "ok"
                            : campaign.status === "ARCHIVED" ||
                                campaign.status === "ENDED"
                              ? "plain"
                              : "warn"
                        }
                      >
                        {campaignStatusWords[campaign.status]}
                      </Chip>
                    </>
                  ) : null}
                  <span className="text-mut block text-sm first-letter:uppercase">
                    {rowWords(campaign, words)}
                  </span>
                </span>
                <span className="text-sm tabular-nums">
                  {campaignReach(campaign)}
                </span>
                {owner ? (
                  <span className="flex gap-4">
                    {archived ? (
                      <LinkButton
                        disabled={busy !== undefined}
                        onClick={() => void bringBack(campaign)}
                      >
                        Bring back
                        <span className="sr-only"> {campaign.name}</span>
                      </LinkButton>
                    ) : (
                      <>
                        <Link
                          href={`/admin/promos/campaigns/${campaign.id}`}
                          className={linkClass}
                        >
                          Edit
                          <span className="sr-only"> {campaign.name}</span>
                        </Link>
                        <LinkButton
                          disabled={busy !== undefined}
                          onClick={() => {
                            setAskError(undefined);
                            setAsking(campaign);
                          }}
                        >
                          Archive
                          <span className="sr-only"> {campaign.name}</span>
                        </LinkButton>
                      </>
                    )}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      <ConfirmDialog
        open={asking !== undefined}
        title={`Archive ${asking?.name ?? "this campaign"}?`}
        action="Archive campaign"
        busyAction="Archiving…"
        busy={busy !== undefined}
        onConfirm={() => void archiveAsked()}
        onClose={() => setAsking(undefined)}
      >
        <p>
          It gives no more points. Points it already gave stay with the members.
          You can bring it back from “Show archived campaigns”; it comes back
          paused.
        </p>
        {askError ? (
          <Notice tone="bad" title="It was not archived" className="mt-3">
            <p>{askError}</p>
          </Notice>
        ) : null}
      </ConfirmDialog>
    </Card>
  );
}
