"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  completeExistingAccountConnection,
  getGetPaymentAccountQueryKey,
  useGetPaymentAccount,
} from "@/api/generated/endpoints/payment-account-controller/payment-account-controller";
import { ApiProblem } from "@/api/http";
import { useSession } from "@/api/session";
import { Button, buttonClass } from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { adminHref, useScreenLocation } from "../locations";
import { atLeast, ownerOnly } from "../permissions";
import { problemText } from "../problems";
import { ConnectStripe } from "./connect-stripe";
import { accountWords, requirementWords } from "./payments-rules";

type Connecting =
  | { step: "idle" }
  | { step: "busy" }
  | { step: "done" }
  | { step: "old" }
  | { step: "failed"; text: string };

/**
 * Where an owner lands after Stripe's pages: finished, left early, declined,
 * or with a link that no longer works. Each says where things stand and
 * what to do next.
 */
export function StripeReturnPage() {
  const params = useSearchParams();
  const router = useRouter();
  const queries = useQueryClient();
  const session = useSession();
  const me = session.status === "signedIn" ? session.profile : undefined;
  const owner = atLeast(me, "OWNER");
  const { locationId, location, ready } = useScreenLocation();
  const id = locationId ?? "";
  const back = params.get("back");
  const code = params.get("code");
  const state = params.get("state");
  const declined = back === "connected" && Boolean(params.get("error"));
  const answering = back === "connected" && Boolean(state) && !declined;
  const [connecting, setConnecting] = useState<Connecting>({
    step: answering ? "busy" : "idle",
  });
  const sent = useRef(false);

  // Stripe's answer goes to the backend once. It works once, so it is then
  // taken out of the address: a reload must not send it again.
  useEffect(() => {
    if (!answering || !ready || !id || !owner || sent.current) return;
    sent.current = true;
    if (!ownerOnly.connectExistingAccount(me)) {
      // An operator never sends Stripe's answer for the owner's account.
      setConnecting({
        step: "failed",
        text: "Only the owner connects a Stripe account the restaurant already has.",
      });
      router.replace(`${adminHref("/payments/stripe", id)}&back=connected`);
      return;
    }
    completeExistingAccountConnection(id, {
      state: state ?? "",
      code: code ?? undefined,
    })
      .then(() => setConnecting({ step: "done" }))
      .catch((error: unknown) =>
        setConnecting(
          error instanceof ApiProblem && error.status === 409
            ? // Already connected: the account below says where it stands.
              { step: "done" }
            : error instanceof ApiProblem && error.status === 422
              ? { step: "old" }
              : { step: "failed", text: problemText(error) },
        ),
      )
      .finally(() => {
        void queries.invalidateQueries({
          queryKey: getGetPaymentAccountQueryKey(id),
        });
        router.replace(`${adminHref("/payments/stripe", id)}&back=connected`);
      });
  }, [answering, ready, id, owner, me, state, code, queries, router]);

  const account = useGetPaymentAccount(id, {
    query: {
      enabled: ready && owner && Boolean(id) && connecting.step !== "busy",
    },
  });
  const data = account.data?.data;
  const words = accountWords(data);
  const needs = requirementWords(data?.requirementsDue);
  const payments = adminHref("/payments", id);
  const ready2 = data?.state === "ACTIVE" && data.payoutsEnabled !== false;

  if (!owner)
    return (
      <PageMain>
        <PageHeader title="Stripe set-up" />
        <Notice tone="info" quiet title="Only an owner sets up card payments">
          <p>Ask an owner of the restaurant to open Payments.</p>
        </Notice>
      </PageMain>
    );

  return (
    <PageMain>
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link href={payments} className="underline underline-offset-[3px]">
          Payments
        </Link>
        <span className="text-mut"> / Stripe set-up</span>
      </nav>
      <PageHeader
        title="Stripe set-up"
        sub={location?.name ? `Card payments at ${location.name}` : undefined}
      />
      <div className="grid max-w-2xl gap-4">
        {declined ? (
          <Notice tone="warn" title="The account was not connected">
            <p>
              You chose not to connect a Stripe account, or Stripe did not allow
              it. Nothing was changed.
            </p>
          </Notice>
        ) : null}
        {back === "refresh" ? (
          <Notice tone="warn" title="That set-up link no longer works">
            <p>
              Stripe’s link was old or already used. Nothing is lost: start
              again below and Stripe carries on where you stopped.
            </p>
          </Notice>
        ) : null}
        {connecting.step === "old" ? (
          <Notice tone="warn" title="That link no longer works">
            <p>
              A link to connect an account works once, for 15 minutes, for the
              owner who started it. Start again below.
            </p>
          </Notice>
        ) : null}
        {connecting.step === "failed" ? (
          <Notice title="The account was not connected">
            <p>{connecting.text}</p>
          </Notice>
        ) : null}

        {connecting.step === "busy" || !ready ? (
          <p role="status" className="text-mut">
            {connecting.step === "busy"
              ? "Connecting your Stripe account…"
              : "Loading…"}
          </p>
        ) : account.isError ? (
          <ProblemNotice
            title="The Stripe account could not be loaded"
            error={account.error}
            onRetry={() => account.refetch()}
          />
        ) : !data ? (
          <p role="status" className="text-mut">
            Asking where the set-up stands…
          </p>
        ) : ready2 ? (
          <>
            <Notice tone="ok" title="Card payments are ready">
              <p>
                Guests can pay by card at {location?.name ?? "this location"},
                and Stripe pays the money out to your bank.
              </p>
            </Notice>
            <div>
              <Link href={payments} className={buttonClass("dark")}>
                Go to Payments
              </Link>
            </div>
          </>
        ) : (
          <Card className="p-4">
            <h2 className="text-base font-bold">
              {data.state === "ONBOARDING"
                ? "The set-up is not finished yet"
                : (words.title ?? "Where the set-up stands")}
            </h2>
            <p className="text-ink2 mt-1 text-sm">
              {data.state === "ONBOARDING"
                ? "Stripe does not have everything yet. If you left early, continue where you stopped. If you just finished, Stripe may need a minute: check again."
                : words.next}
            </p>
            {needs.length > 0 ? (
              <>
                <p className="mt-2 text-sm font-semibold">
                  Stripe still needs:
                </p>
                <ul className="mt-1 list-disc pl-5 text-sm">
                  {needs.map((need) => (
                    <li key={need}>{need}</li>
                  ))}
                </ul>
              </>
            ) : null}
            <ConnectStripe locationId={id} account={data} />
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button
                small
                busy={account.isFetching}
                onClick={() => void account.refetch()}
              >
                {account.isFetching ? "Checking…" : "Check again"}
              </Button>
              <Link
                href={payments}
                className="text-sm underline underline-offset-[3px]"
              >
                Back to Payments
              </Link>
            </div>
          </Card>
        )}
      </div>
    </PageMain>
  );
}
