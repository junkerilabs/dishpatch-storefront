"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Fragment, type ReactNode, useEffect, useState } from "react";
import { ApiProblem } from "@/api/http";
import { useSession } from "@/api/session";
import { TooltipProvider } from "@/components/ui/tooltip";

/**
 * A refusal is final, except "too many requests" and "busy" when the backend
 * asks for a short wait. A longer wait is shown to the person instead.
 */
export function canRetry(error: unknown) {
  if (!(error instanceof ApiProblem)) return true;
  if (error.status === 429 || error.status === 503)
    return error.retryAfter !== undefined && error.retryAfter <= 5;
  return error.status >= 500;
}

function newClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (count, error) => count < 2 && canRetry(error),
        retryDelay: (count, error) =>
          error instanceof ApiProblem && error.retryAfter !== undefined
            ? error.retryAfter * 1000
            : Math.min(1000 * 2 ** count, 30_000),
      },
    },
  });
}

export function Providers({ children }: { children: ReactNode }) {
  // What one person loaded must never be shown to the next. When a signed-in
  // person leaves, or another takes their place, the page gets an empty cache
  // and starts again, in the same render: nothing is drawn from the old one.
  // A guest signing in keeps what they had, such as their cart.
  const session = useSession();
  const who = session.status === "signedIn" ? session.profile.id : undefined;
  const [shown, setShown] = useState(() => ({
    who,
    turn: 0,
    client: newClient(),
  }));
  let current = shown;
  if (shown.who !== who) {
    current =
      shown.who === undefined
        ? { ...shown, who }
        : { who, turn: shown.turn + 1, client: newClient() };
    setShown(current);
  }
  const { client } = current;
  useEffect(
    () => () => {
      // The cache that was just replaced.
      void client.cancelQueries();
      client.clear();
    },
    [client],
  );

  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <Fragment key={current.turn}>{children}</Fragment>
      </TooltipProvider>
    </QueryClientProvider>
  );
}
