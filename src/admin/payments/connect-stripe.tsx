"use client";

import { useState } from "react";
import {
  startExistingAccountConnection,
  startPaymentOnboarding,
} from "@/api/generated/endpoints/payment-account-controller/payment-account-controller";
import type { PaymentAccountResponse } from "@/api/generated/model";
import { ApiProblem, NotSent } from "@/api/http";
import { useSession } from "@/api/session";
import { Button } from "@/components/admin/button";
import { Notice } from "@/components/admin/notice";
import { operatorOf, ownerOnly } from "../permissions";
import { problemText } from "../problems";

/**
 * Leaves for Stripe by way of the pass-through, which notes the site to come
 * back to. A form, so the browser itself says which site it was sent from.
 */
export function leaveForStripe(url: string, locationId: string) {
  const form = document.createElement("form");
  form.method = "post";
  form.action = `${process.env.NEXT_PUBLIC_PAYMENTS_RETURN_ORIGIN ?? ""}/settings/payments/leave`;
  for (const [name, value] of [
    ["to", url],
    ["location", locationId],
  ]) {
    const field = document.createElement("input");
    field.type = "hidden";
    field.name = name;
    field.value = value;
    form.append(field);
  }
  document.body.append(form);
  form.submit();
}

/** Why Stripe's page could not be opened, in plain words. */
export function connectProblem(error: unknown, existing: boolean) {
  if (error instanceof ApiProblem) {
    if (error.code === "PAYMENT_ACCOUNT_EXISTS" || error.status === 409)
      return "This location already has a Stripe account. Open Payments again to see where it stands.";
    if (existing && error.status === 422)
      return "Connecting an account you already have is not available here. Set up with Stripe instead: it takes about ten minutes.";
    if (error.status === 502 || error.status === 503)
      return "Stripe did not answer. Try again in a minute.";
  }
  return problemText(error);
}

type Way = "new" | "existing";

/**
 * The ways to Stripe's own pages for one location: start or continue its
 * set-up, or connect an account the owner already has. Identity and bank
 * details are given on Stripe's pages, never here.
 */
export function ConnectStripe({
  locationId,
  account,
}: {
  locationId: string;
  account: PaymentAccountResponse | undefined;
}) {
  const session = useSession();
  const me = session.status === "signedIn" ? session.profile : undefined;
  const operator = operatorOf(me) !== undefined;
  const [going, setGoing] = useState<Way>();
  const [problem, setProblem] = useState<string>();
  const state = account?.state;
  // An account that was started is continued. Only a location without one
  // can take an account the owner already has.
  const fresh = state === "NOT_STARTED" || state === "DISCONNECTED";
  const label =
    state === "ONBOARDING"
      ? "Continue the set-up on Stripe"
      : fresh
        ? "Set up with Stripe"
        : "Give Stripe what it needs";

  async function go(way: Way) {
    if (going) return;
    setGoing(way);
    setProblem(undefined);
    try {
      const { data } = await (way === "new"
        ? startPaymentOnboarding(locationId)
        : startExistingAccountConnection(locationId));
      if (!data.url) throw new Error("no address");
      // The page is left: the button stays busy until Stripe's opens.
      leaveForStripe(data.url, locationId);
    } catch (error) {
      // An operator who closed the code-and-reason question changed nothing.
      if (!(error instanceof NotSent))
        setProblem(connectProblem(error, way === "existing"));
      setGoing(undefined);
    }
  }

  return (
    <div className="mt-3 grid gap-2">
      {problem ? (
        <Notice title="Stripe’s page could not be opened">
          <p>{problem}</p>
        </Notice>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="dark"
          busy={going === "new"}
          disabled={Boolean(going)}
          onClick={() => void go("new")}
        >
          {going === "new" ? "Opening Stripe…" : label}
        </Button>
        {fresh && ownerOnly.connectExistingAccount(me) ? (
          <Button
            busy={going === "existing"}
            disabled={Boolean(going)}
            onClick={() => void go("existing")}
          >
            {going === "existing"
              ? "Opening Stripe…"
              : "Connect a Stripe account you already have"}
          </Button>
        ) : null}
      </div>
      <p className="text-ink2 text-[13px]">
        You leave this site for Stripe’s pages and come back here when you are
        done. Who runs the business and which bank gets the money are given to
        Stripe, never to this site.
      </p>
      {operator ? (
        <p className="text-ink2 text-[13px]">
          {fresh
            ? "Only the owner connects a Stripe account the restaurant already has. "
            : ""}
          Keep the console open: when you come back from Stripe, this window
          asks it to let you in again. If it cannot, open the admin from the
          console once more.
        </p>
      ) : null}
    </div>
  );
}
