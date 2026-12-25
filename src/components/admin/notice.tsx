import { cn } from "cn";
import type { ReactNode } from "react";

const tones = {
  bad: "bg-badbg text-badtx border-badline",
  warn: "bg-warnbg text-warntx border-warntx/30",
  info: "bg-infobg text-infotx border-infotx/30",
  ok: "bg-okbg text-oktx border-oktx/30",
} as const;

/**
 * A message above a form or a table. An error is announced at once
 * (role="alert"); the others wait their turn (role="status").
 */
export function Notice({
  tone = "bad",
  title,
  children,
  requestId,
  className,
  quiet = false,
}: {
  /** A standing fact about the page, not news: it is not announced. */
  quiet?: boolean;
  tone?: keyof typeof tones;
  title?: string;
  children?: ReactNode;
  /** Shown so support can find the request. */
  requestId?: string;
  className?: string;
}) {
  return (
    <div
      role={quiet ? undefined : tone === "bad" ? "alert" : "status"}
      className={cn(
        "rounded-md border px-3 py-2.5 text-sm",
        tones[tone],
        className,
      )}
    >
      {title ? <p className="font-bold">{title}</p> : null}
      {children}
      {requestId ? (
        <p className="mt-1 font-mono text-xs">Request ID: {requestId}</p>
      ) : null}
    </div>
  );
}
