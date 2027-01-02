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
import { Card } from "@/components/admin/card";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Switch } from "@/components/admin/switch";
import { versionTag } from "../menu/menu-rules";
import { usePromoSetting } from "../promos/use-promo-setting";
import {
  checkForm,
  emailKinds,
  emailProblem,
  formOf,
  offerLine,
  salesLine,
} from "./email-rules";

/** What stops the emails for everybody, and who can get them at all. */
export function Readers({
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
            Nothing goes out until{" "}
            <Link href="/admin/settings" className={linkClass}>
              emails to guests
            </Link>{" "}
            are on for a location.
          </p>
        </Notice>
      ) : null}
      {readers === 0 ? (
        <Notice tone="info" quiet>
          <p>
            No guest has asked for offers yet. They tick a box at checkout or
            switch offers on in their account, and only they get these emails.
          </p>
        </Notice>
      ) : null}
    </>
  );
}

/** The emails a restaurant sends by itself, each with its switch and results. */
export function AutomaticEmails() {
  const { owner, signedIn, words } = usePromoSetting();
  const queries = useQueryClient();
  const router = useRouter();
  const list = useListAutomaticEmails({ query: { enabled: owner } });
  const overview = list.data?.data;
  const [busy, setBusy] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [said, setSaid] = useState("");

  async function turn(
    email: AutomaticEmailResponse,
    on: boolean,
    about: (typeof emailKinds)[number],
  ) {
    setProblem(undefined);
    const checked = checkForm(about.kind, { ...formOf(email), enabled: on });
    // Something is still to be chosen: that is on the email's own page.
    if (!checked.request)
      return router.push(`/admin/automatic-emails/${about.slug}?on=1`);
    setBusy(about.kind);
    try {
      await changeAutomaticEmail(
        about.kind,
        checked.request,
        ifMatch(versionTag(email)),
      );
      setSaid(
        on
          ? `${about.title} is on. It goes out from now on.`
          : `${about.title} is off. Codes that guests have keep working.`,
      );
    } catch (error) {
      setProblem(emailProblem(error));
    } finally {
      await queries.invalidateQueries({
        queryKey: getListAutomaticEmailsQueryKey(),
      });
      setBusy(undefined);
    }
  }

  if (signedIn && !owner)
    return (
      <PageMain>
        <PageHeader title="Automatic emails" />
        <Notice tone="info" title="These emails are an owner’s to set up">
          <p>Ask an owner if one needs changing.</p>
        </Notice>
      </PageMain>
    );

  const readers = overview?.readers;
  return (
    <PageMain>
      <PageHeader
        title="Automatic emails"
        sub={
          readers
            ? `${readers.toLocaleString("en-US")} ${readers === 1 ? "guest wants" : "guests want"} your offers by email`
            : "Offers that go to your guests by themselves"
        }
      />
      <Readers readers={readers} guestEmailsOff={overview?.guestEmailsOff} />
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
      {problem ? (
        <Notice tone="bad" title="That did not work">
          <p>{problem}</p>
        </Notice>
      ) : null}
      {list.isError ? (
        <ProblemNotice
          title="The emails could not be loaded"
          error={list.error}
          onRetry={() => void list.refetch()}
        />
      ) : null}
      {!overview && !list.isError ? (
        <p role="status" className="text-mut">
          Loading the emails…
        </p>
      ) : null}
      {overview ? (
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(400px,100%),1fr))] gap-[clamp(14px,1.8vw,20px)] p-0">
          {emailKinds.map((about) => {
            const email = overview.emails?.find(
              (one) => one.kind === about.kind,
            );
            if (!email) return null;
            const on = email.enabled ?? false;
            const href = `/admin/automatic-emails/${about.slug}`;
            return (
              <li key={about.kind} className="grid min-w-0">
                <Card
                  aria-labelledby={`email-${about.slug}`}
                  className="grid content-start gap-4 p-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <h2
                        id={`email-${about.slug}`}
                        className="font-heading text-lg leading-[1.2] font-extrabold tracking-[-0.015em]"
                      >
                        {about.title}
                      </h2>
                      <p className="text-mut mt-1 text-sm">
                        {about.who(email.afterCount ?? 1)}
                      </p>
                    </div>
                    <Switch
                      label={`${about.title}: ${on ? "on" : "off"}`}
                      checked={on}
                      disabled={busy !== undefined}
                      onClick={() => void turn(email, !on, about)}
                    />
                  </div>
                  {email.dishGone ? (
                    <Notice tone="warn" quiet>
                      <p>
                        The free dish left the menu, so this email waits until
                        you choose another one.
                      </p>
                    </Notice>
                  ) : null}
                  <p className="font-bold">{offerLine(email, words)}</p>
                  <dl className="border-line m-0 grid grid-cols-3 gap-3 border-t pt-3">
                    {[
                      ["Sent", (email.sent ?? 0).toLocaleString("en-US")],
                      [
                        "Codes used",
                        (email.codesUsed ?? 0).toLocaleString("en-US"),
                      ],
                      ["Sales", salesLine(email)],
                    ].map(([label, value]) => (
                      <div key={label} className="min-w-0">
                        <dt className="text-mut text-[13px]">{label}</dt>
                        <dd className="m-0 font-bold break-words tabular-nums">
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <Link
                    href={href}
                    className={`${linkClass} justify-self-start`}
                  >
                    Edit and preview
                    <span className="sr-only"> {about.title}</span>
                  </Link>
                </Card>
              </li>
            );
          })}
        </ul>
      ) : null}
      <p className="text-mut text-[13px]">
        They go out between 10 AM and 1 PM, and nobody gets two in 28 days. Only
        a birthday treat comes anyway.
      </p>
    </PageMain>
  );
}
