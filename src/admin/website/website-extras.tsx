"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CircleCheck, CircleDashed } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useGetManagedSiteDesign } from "@/api/generated/endpoints/admin-site-design-controller/admin-site-design-controller";
import { useGetBranding } from "@/api/generated/endpoints/branding-controller/branding-controller";
import {
  getListDesignRequestsQueryKey,
  sendDesignRequest,
  useListDesignRequests,
} from "@/api/generated/endpoints/design-request-controller/design-request-controller";
import { useGetPaymentAccount } from "@/api/generated/endpoints/payment-account-controller/payment-account-controller";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { Field, Textarea } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { formatDate } from "@/lib/format";
import { platformName } from "@/lib/platform";
import { adminHref } from "../locations";
import { designProblem, REQUEST_MAX, requestStatus } from "./design-rules";

const day: Intl.DateTimeFormatOptions = { dateStyle: "medium" };

/**
 * How the site looks is set by the platform's people. An owner asks for a
 * change in words here, and sees whether it was done.
 */
export function DesignRequests({ timeZone }: { timeZone: string | undefined }) {
  // The backend's own order is the newest first.
  const query = { size: 20 };
  const found = useListDesignRequests(query, {
    query: { queryKey: getListDesignRequestsQueryKey(query) },
  });
  const queries = useQueryClient();
  const [note, setNote] = useState("");
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<string>();
  const requests = found.data?.data.content;

  async function send() {
    const words = note.trim();
    setMissing(!words);
    setSent(false);
    setProblem(undefined);
    if (!words || busy) return;
    setBusy(true);
    try {
      await sendDesignRequest({ note: words });
      setNote("");
      setSent(true);
      await queries.invalidateQueries({
        queryKey: ["/api/v1/admin/design-requests"],
      });
    } catch (error) {
      setProblem(designProblem(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card aria-labelledby="site-design" className="min-w-0">
      <CardHead id="site-design" title="Design" />
      <div className="grid items-start gap-4 px-4 pb-4 md:grid-cols-2">
        <p className="text-ink2 text-sm">
          The layout, colours and fonts of your site are set by {platformName},
          so it always looks finished. You change what it says and shows: the
          menu, photos, home page sections, pop-ups and hours. Want the design
          itself changed? Write what you would like. A person at {platformName}{" "}
          reads it and makes the change; it then shows on your site at once.
        </p>
        <form
          noValidate
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          {sent ? (
            <Notice tone="ok" title={`Sent to ${platformName}`}>
              <p>It is in the list below, and shows there when it is done.</p>
            </Notice>
          ) : null}
          {problem ? (
            <Notice title="Your request was not sent">
              <p>{problem}</p>
            </Notice>
          ) : null}
          <Field
            label="What would you like changed?"
            hint={`For example: a darker header, or our new logo colours. ${REQUEST_MAX - note.length} characters left.`}
            error={missing ? "Write what you would like changed." : undefined}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={3}
                required
                maxLength={REQUEST_MAX}
                value={note}
                onChange={(event) => {
                  setNote(event.target.value);
                  setMissing(false);
                }}
              />
            )}
          </Field>
          <div>
            <Button type="submit" variant="dark" busy={busy}>
              Send to {platformName}
            </Button>
          </div>
        </form>
      </div>
      {found.isError ? (
        <div className="px-4 pb-4">
          <ProblemNotice
            title="Your earlier requests could not be loaded"
            error={found.error}
            onRetry={() => found.refetch()}
          />
        </div>
      ) : requests?.length ? (
        <ul
          aria-label="Design changes you asked for"
          className="m-0 list-none p-0"
        >
          {requests.map((request) => {
            const status = requestStatus(request);
            return (
              <li
                key={request.id}
                className="border-line grid gap-1 border-t px-4 py-3 text-sm"
              >
                <p className="[overflow-wrap:anywhere] whitespace-pre-line">
                  {request.note}
                </p>
                <p className="text-mut flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
                  <Chip tone={status.tone}>{status.label}</Chip>
                  <span>
                    Sent {formatDate(request.sentAt, timeZone, day)}
                    {request.sentBy ? ` by ${request.sentBy}` : ""}
                    {request.status === "DONE" && request.doneAt
                      ? ` · done ${formatDate(request.doneAt, timeZone, day)}`
                      : ` · a person at ${platformName} reads it`}
                  </span>
                </p>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Card>
  );
}

type Step = { name: string; done: boolean; href?: string };

/**
 * What is still missing before the site is complete. Only steps the server
 * can answer for are listed; one whose answer could not be read is left out.
 */
export function SetupList({
  owner,
  locationId,
  locationName,
  dishesWithoutPhoto,
}: {
  owner: boolean;
  locationId: string | undefined;
  locationName: string | undefined;
  /** How many dishes guests see without a photo, when the menu was read. */
  dishesWithoutPhoto: number | undefined;
}) {
  const branding = useGetBranding();
  const design = useGetManagedSiteDesign();
  // Only an owner reads a location's Stripe account.
  const account = useGetPaymentAccount(locationId ?? "", {
    query: { enabled: owner && Boolean(locationId), retry: false },
  });
  const steps: Step[] = [
    ...(branding.data
      ? [
          {
            name: "Upload your logo",
            done: Boolean(branding.data.data.logoUrl),
            href: "#site-brand",
          },
        ]
      : []),
    ...(design.data
      ? [
          {
            name: "Publish your home page",
            done:
              Boolean(design.data.data.publishedAt) &&
              design.data.data.unpublishedChanges !== true,
            href: "#site-home",
          },
        ]
      : []),
    ...(account.data
      ? [
          {
            name: `Take card payments at ${locationName ?? "this location"}`,
            done: account.data.data.state === "ACTIVE",
            href: adminHref("/payments", locationId),
          },
        ]
      : []),
    ...(dishesWithoutPhoto !== undefined
      ? [
          {
            name:
              dishesWithoutPhoto === 0
                ? "Add photos to your menu items"
                : `Add photos to ${dishesWithoutPhoto} menu ${dishesWithoutPhoto === 1 ? "item" : "items"}`,
            done: dishesWithoutPhoto === 0,
            href: adminHref("/menu", locationId),
          },
        ]
      : []),
  ];
  if (steps.length === 0) return null;
  const done = steps.filter((step) => step.done).length;
  return (
    <Card aria-labelledby="site-setup" className="min-w-0">
      <CardHead id="site-setup" title="Finish setting up">
        <Chip tone={done === steps.length ? "ok" : "plain"}>
          {done} of {steps.length} done
        </Chip>
      </CardHead>
      <ul className="m-0 list-none p-0">
        {steps.map((step) => (
          <li
            key={step.name}
            className="border-line flex min-h-11 items-center gap-2 border-t px-4 py-2 text-sm"
          >
            {step.done ? (
              <CircleCheck
                aria-hidden="true"
                className="text-ok size-5 flex-none"
              />
            ) : (
              <CircleDashed
                aria-hidden="true"
                className="text-mut size-5 flex-none"
              />
            )}
            {step.done ? (
              <span className="text-mut">
                {step.name}
                <span className="sr-only">: done</span>
              </span>
            ) : step.href ? (
              <Link
                href={step.href}
                className="font-bold underline underline-offset-[3px]"
              >
                {step.name}
              </Link>
            ) : (
              <span className="font-bold">{step.name}</span>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
