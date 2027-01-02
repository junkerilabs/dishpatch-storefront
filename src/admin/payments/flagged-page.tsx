"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import {
  getListFlaggedPaymentsQueryKey,
  resolvePaymentFlag,
  useListFlaggedPayments,
} from "@/api/generated/endpoints/flagged-payment-controller/flagged-payment-controller";
import type { FlaggedPaymentResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { useSession } from "@/api/session";
import { Button, linkClass } from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { Field, Textarea } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { adminHref, useScreenLocation } from "../locations";
import { atLeast } from "../permissions";
import { problemText } from "../problems";
import { FLAG_NOTE_MAX, flagWords, waitedWords } from "./payments-rules";

/** As many as one page of the server's list holds. */
const SIZE = 100;
const amountOf = (flag: FlaggedPaymentResponse) =>
  formatMoney({ amount: flag.amount ?? "0", currency: flag.currency ?? "USD" });

/**
 * The payments the server flagged for a person to look at, oldest first,
 * each with why, its order, and a place to write down what was done.
 */
export function FlaggedPage() {
  const session = useSession();
  const me = session.status === "signedIn" ? session.profile : undefined;
  const manager = atLeast(me, "MANAGER");
  const { locationId, location, ready } = useScreenLocation();
  const query = { size: SIZE };
  const flagged = useListFlaggedPayments(query, {
    query: {
      queryKey: getListFlaggedPaymentsQueryKey(query),
      enabled: ready && manager,
    },
  });
  const queries = useQueryClient();
  const [done, setDone] = useState<string>();

  const back = adminHref("/payments", locationId);
  const crumb = (
    <nav aria-label="Breadcrumb" className="text-sm">
      <Link href={back} className="underline underline-offset-[3px]">
        Payments
      </Link>
      <span className="text-mut"> / Flagged payments</span>
    </nav>
  );
  if (!manager)
    return (
      <PageMain>
        {crumb}
        <PageHeader title="Flagged payments" />
        <Notice
          tone="info"
          quiet
          title="Only managers and owners can see flagged payments"
        >
          <p>Ask a manager to review a payment.</p>
        </Notice>
      </PageMain>
    );

  const page = flagged.data?.data;
  // The list covers all the person's locations: this screen is about one.
  const here = page?.content.filter((flag) => flag.locationId === locationId);
  const more = (page?.page.totalElements ?? 0) > (page?.content.length ?? 0);

  return (
    <PageMain>
      {crumb}
      <PageHeader title="Flagged payments" />
      <Notice tone="info" quiet title="Clearing a flag doesn’t refund money">
        <p>To refund, open the order.</p>
      </Notice>
      {done ? (
        <Notice tone="ok">
          <p>{done}</p>
        </Notice>
      ) : null}
      {flagged.isError ? (
        <ProblemNotice
          title="Flagged payments could not be loaded"
          error={flagged.error}
          onRetry={() => flagged.refetch()}
        />
      ) : !here ? (
        <p className="text-mut" aria-busy>
          Loading flagged payments…
        </p>
      ) : here.length === 0 ? (
        <Card className="px-4 py-6 text-center">
          <p className="font-bold">No flagged payments</p>
        </Card>
      ) : (
        <ul aria-label="Flagged payments" className="grid gap-3">
          {here.map((flag) => (
            <li key={flag.paymentId}>
              <Flag
                flag={flag}
                locationId={locationId}
                timeZone={location?.timeZone}
                onResolved={(gone) => {
                  setDone(
                    gone
                      ? `Someone else already cleared the flag on the ${amountOf(flag)} payment.`
                      : `Flag cleared on the ${amountOf(flag)} payment. Note saved.`,
                  );
                  void queries.invalidateQueries({
                    queryKey: ["/api/v1/payments/flagged"],
                  });
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {more ? (
        <p className="text-mut text-sm">
          Showing the {SIZE} oldest flags across all locations. Clear some to
          see more.
        </p>
      ) : null}
    </PageMain>
  );
}

function Flag({
  flag,
  locationId,
  timeZone,
  onResolved,
}: {
  flag: FlaggedPaymentResponse;
  locationId: string | undefined;
  timeZone: string | undefined;
  /** `gone`: the flag had already been cleared by someone else. */
  onResolved: (gone: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const title = `${amountOf(flag)} payment flagged`;

  async function save() {
    const resolution = note.trim();
    setMissing(!resolution);
    if (!resolution || busy || !flag.paymentId) return;
    setBusy(true);
    setFailure(undefined);
    try {
      await resolvePaymentFlag(flag.paymentId, { resolution });
      onResolved(false);
    } catch (error) {
      // Not found: the flag is no longer open, so someone cleared it.
      if (error instanceof ApiProblem && error.status === 404) onResolved(true);
      else setFailure(problemText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="grid gap-3 px-4 py-4">
      <div className="grid gap-1">
        <h2 className="text-base font-bold">{title}</h2>
        <p className="text-ink2">{flagWords(flag)}</p>
        <p className="text-mut text-sm">
          {[formatDate(flag.flaggedAt, timeZone), waitedWords(flag.ageSeconds)]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {flag.orderId ? (
          <Link
            href={adminHref(`/orders/${flag.orderId}`, locationId)}
            className={linkClass}
          >
            View order
          </Link>
        ) : null}
        {open ? null : (
          <Button variant="outline" onClick={() => setOpen(true)}>
            Add note{" "}
            <span className="sr-only">for the {amountOf(flag)} payment</span>
          </Button>
        )}
      </div>
      {open ? (
        <form
          noValidate
          className="grid gap-3 border-t border-line pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          {failure ? (
            <Notice title="Note not saved">
              <p>{failure}</p>
            </Notice>
          ) : null}
          <Field
            label="What was done"
            hint={`Example: Refunded the guest from the order. ${FLAG_NOTE_MAX - note.length} characters left.`}
            error={missing ? "Enter what was done." : undefined}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={3}
                required
                maxLength={FLAG_NOTE_MAX}
                value={note}
                onChange={(event) => {
                  setNote(event.target.value);
                  setMissing(false);
                }}
              />
            )}
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="dark" busy={busy}>
              Save and clear flag
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setMissing(false);
                setFailure(undefined);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
    </Card>
  );
}
