"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import {
  approveProgramRequest,
  refuseProgramRequest,
  reviewProgramRequest,
} from "@/api/generated/endpoints/program-access-controller/program-access-controller";
import { ApiProblem } from "@/api/http";
import { useSession } from "@/api/session";
import { Button, LinkButton, linkClass } from "@/components/admin/button";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { useMyLocations } from "../locations";
import { atLeast, roleNames, roleOf } from "../permissions";
import { CardTitle, SignInFrame } from "../sign-in-frame";
import { SignOutFailed, useSignOut } from "../use-sign-out";
import { WhatItReads } from "./what-it-reads";

const codeOf = (error: unknown) =>
  error instanceof ApiProblem ? error.code : undefined;

/** The website a chat app goes back to, or the person's own computer. */
const returnWords = (host: string | undefined) =>
  !host || ["localhost", "127.0.0.1", "[::1]"].includes(host)
    ? "an app on this computer"
    : host;

/**
 * Where an owner or manager lets a chat app read the restaurant (KAN-400).
 * The backend sent the browser here with the app's request as the address's
 * query. It is passed on unread, exactly as it came, and nothing about the
 * app is believed that the backend has not checked.
 */
export function ApproveChatAgent({ restaurant }: { restaurant: string }) {
  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const manager = atLeast(profile, "MANAGER");
  const owner = atLeast(profile, "OWNER");
  const role = roleOf(profile);
  // This is drawn only once somebody is signed in, so never on the server.
  const [query] = useState(() => window.location.search);
  const review = useQuery({
    queryKey: ["program-request", query],
    queryFn: () => reviewProgramRequest({ query }),
    enabled: manager && query !== "",
    staleTime: Number.POSITIVE_INFINITY,
  });
  const { locations } = useMyLocations(profile);
  const [busy, setBusy] = useState<"allow" | "refuse">();
  const [failure, setFailure] = useState<unknown>();
  const leaving = useSignOut();

  async function answer(how: "allow" | "refuse") {
    if (busy) return;
    setBusy(how);
    setFailure(undefined);
    try {
      const { data } = await (how === "allow"
        ? approveProgramRequest({ query })
        : refuseProgramRequest({ query }));
      // Stays busy: the chat app's page takes this one's place.
      window.location.assign(data.redirectTo ?? "/admin");
    } catch (error) {
      setFailure(error);
      setBusy(undefined);
    }
  }

  const account = (
    <div className="text-mut border-line grid gap-1 border-t pt-3 text-sm">
      {leaving.failed ? <SignOutFailed /> : null}
      <p>
        Signed in as {profile?.name || profile?.email}
        {role ? `, ${roleNames[role].toLowerCase()}` : ""}.
      </p>
      <LinkButton
        className="-my-2 justify-self-start"
        disabled={leaving.busy}
        onClick={() => void leaving.leave()}
      >
        Use another account
      </LinkButton>
    </div>
  );
  const stop = (title: string, text: React.ReactNode) => (
    <SignInFrame>
      <CardTitle>{title}</CardTitle>
      <div role="status" className="grid gap-2">
        {text}
      </div>
      {account}
    </SignInFrame>
  );

  if (!manager)
    return stop(
      "Ask an owner or a manager",
      <p>A staff account cannot connect a chat agent to {restaurant}.</p>,
    );

  const problem = review.error ?? failure;
  const code = query === "" ? "INVALID_PROGRAM_REQUEST" : codeOf(problem);
  if (code === "PROGRAM_ACCESS_OFF")
    return stop(
      `Chat agents are off at ${restaurant}`,
      owner ? (
        <p>
          Turn them on under{" "}
          <Link href="/admin/settings?tab=security" className={linkClass}>
            Settings, Security
          </Link>
          . Then connect again from the chat app.
        </p>
      ) : (
        <p>
          An owner can turn them on under Settings, Security. Then connect again
          from the chat app.
        </p>
      ),
    );
  if (code === "PROGRAM_ACCESS_NOT_AVAILABLE")
    return stop(
      "Chat agents are not available yet",
      <p>{restaurant} cannot be connected to a chat app for now.</p>,
    );
  if (code === "INVALID_PROGRAM_REQUEST")
    return stop(
      "This link does not work",
      <p>
        It is not complete, or the chat app is not known here. Nothing was
        connected. Start again from the chat app.
      </p>,
    );
  if (review.error)
    return (
      <SignInFrame>
        <CardTitle>Connect a chat agent</CardTitle>
        <ProblemNotice
          title="The request could not be read"
          error={review.error}
          onRetry={() => void review.refetch()}
        />
        {account}
      </SignInFrame>
    );
  const asked = review.data?.data;
  if (!asked)
    return (
      <SignInFrame>
        <CardTitle>Connect a chat agent</CardTitle>
        <p role="status" className="text-mut">
          {review.fetchStatus === "paused"
            ? "You are offline. This goes on when the connection is back."
            : "Loading…"}
        </p>
      </SignInFrame>
    );

  const back = returnWords(asked.returnsTo);
  return (
    <SignInFrame>
      <CardTitle>
        Let {asked.programName} read {restaurant}?
      </CardTitle>
      <Notice tone="warn" quiet>
        <p>
          This takes you back to <b className="break-all">{back}</b>. Any app
          can call itself {asked.programName}, so go on only if that is where
          you came from.
        </p>
      </Notice>
      <WhatItReads owner={owner} heading="h2" />
      <p className="text-[15px]">
        <b>{locations.length === 1 ? "Location" : "Locations"}:</b>{" "}
        {owner && locations.length !== 1
          ? "all of them"
          : locations.map(({ name }) => name).join(", ") || "none"}
      </p>
      {failure ? (
        <ProblemNotice title="That did not work" error={failure} />
      ) : null}
      <div className="grid gap-2">
        <Button
          variant="primary"
          busy={busy === "allow"}
          disabled={busy === "refuse"}
          onClick={() => void answer("allow")}
        >
          Allow
        </Button>
        <Button
          busy={busy === "refuse"}
          disabled={busy === "allow"}
          onClick={() => void answer("refuse")}
        >
          Don’t allow
        </Button>
      </div>
      <p className="text-mut text-sm">
        You can disconnect it at any time under Settings, Security.
      </p>
      {account}
    </SignInFrame>
  );
}
