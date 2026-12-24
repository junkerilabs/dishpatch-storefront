"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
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

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: (count, error) => count < 2 && canRetry(error),
            retryDelay: (count, error) =>
              error instanceof ApiProblem && error.retryAfter !== undefined
                ? error.retryAfter * 1000
                : Math.min(1000 * 2 ** count, 30_000),
          },
        },
      }),
  );
  // What one person loaded must not be shown to the next. Everything cached
  // goes when someone signs out or a different person signs in.
  const session = useSession();
  const who = session.status === "signedIn" ? session.profile.id : undefined;
  const [shownTo, setShownTo] = useState(who);
  useEffect(() => {
    if (who === shownTo) return;
    if (shownTo !== undefined) {
      void client.cancelQueries();
      client.clear();
    }
    setShownTo(who);
  }, [who, shownTo, client]);

  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>{children}</TooltipProvider>
    </QueryClientProvider>
  );
}
