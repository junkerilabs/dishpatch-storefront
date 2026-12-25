"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { ApiProblem } from "@/api/http";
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
  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>{children}</TooltipProvider>
    </QueryClientProvider>
  );
}
