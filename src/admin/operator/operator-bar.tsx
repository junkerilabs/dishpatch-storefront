"use client";

import { cn } from "cn";
import { ShieldUserIcon } from "lucide-react";
import { useEffect, useState } from "react";
import {
  leaveOperatorAccess,
  type OperatorAccess,
} from "@/api/operator-access";
import { Button } from "@/components/admin/button";
import { operatorRoleNames } from "../permissions";

/** How tall the bar is. The sidebar starts below it. */
export const operatorBarHeight = "56px";

/** "3:42 PM", in the operator's own time. */
export const endsAtText = (expiresAt: string) => {
  const date = new Date(expiresAt);
  return Number.isNaN(date.getTime())
    ? ""
    : new Intl.DateTimeFormat("en-US", {
        hour: "numeric",
        minute: "2-digit",
      }).format(date);
};

/** "37 minutes left", "1 minute left", "Less than a minute left". */
export function timeLeftText(expiresAt: string, now: number) {
  const minutes = Math.floor((Date.parse(expiresAt) - now) / 60_000);
  if (!(minutes >= 1)) return "Less than a minute left";
  return `${minutes} minute${minutes === 1 ? "" : "s"} left`;
}

/**
 * On every admin screen while a Coneeko operator works inside the
 * restaurant (DS-106): who they are, when their session ends, and the way
 * out. Staff never see it.
 */
export function OperatorBar({
  access,
}: {
  access: Extract<OperatorAccess, { status: "active" }>;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(tick);
  }, []);

  async function leave() {
    setBusy(true);
    setFailed(false);
    try {
      await leaveOperatorAccess();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  const soon = Date.parse(access.expiresAt) - now < 5 * 60_000;
  return (
    <section
      aria-label="Operator access"
      style={{ minHeight: operatorBarHeight }}
      className={cn(
        "border-ink/20 text-ink sticky top-0 z-40 flex items-center gap-3 border-b px-[clamp(12px,2.4vw,28px)] py-1.5",
        soon ? "bg-warnbg" : "bg-hl",
      )}
    >
      <ShieldUserIcon aria-hidden="true" className="size-6 flex-none" />
      <p className="min-w-0 flex-1 leading-[1.25]">
        <b className="block truncate">
          <span className="max-sm:sr-only">Operator access: </span>
          {access.operatorName}
          <span className="font-semibold">
            {" · "}
            {operatorRoleNames[access.role]}
          </span>
        </b>
        <span className="block truncate text-[13px]">
          {failed ? (
            <span role="alert" className="text-badtx font-bold">
              Could not leave. You are still inside. Try again.
            </span>
          ) : (
            <>
              Ends at {endsAtText(access.expiresAt)}
              {" · "}
              {timeLeftText(access.expiresAt, now)}
            </>
          )}
        </span>
      </p>
      <Button
        variant="dark"
        small
        busy={busy}
        aria-label="Leave this restaurant"
        className="flex-none"
        onClick={() => void leave()}
      >
        <span>
          Leave<span className="max-sm:hidden"> this restaurant</span>
        </span>
      </Button>
    </section>
  );
}
