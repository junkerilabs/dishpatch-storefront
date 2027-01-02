"use client";

import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { AppForm } from "@/storefront/app-check/forms";

/** How long the check may take to show itself before the form stops waiting. */
const patienceMs = 10_000;

/** What the person reads when the form was refused and there is no check to do. */
export const checkNotLoaded =
  "The security check could not load. Reload the page, then try again.";

const onResize = (changed: () => void) => {
  window.addEventListener("resize", changed);
  return () => window.removeEventListener("resize", changed);
};

/**
 * Whether the check must be the small one: it is 300 px wide otherwise, which
 * a card on a narrow phone has no room for. `room` is the window it needs.
 */
export const useSmallCheck = (room = 382) =>
  useSyncExternalStore(
    onResize,
    () => window.innerWidth < room,
    () => false,
  );

/**
 * The bot check of a form that signs someone in or creates an account, and of
 * the app's forms: shown from the first try, and good for one try. `action`
 * ties its token to the form it was made on, and a window with less than `room`
 * gets the small check.
 */
export function useBotCheck(
  siteKey: string | undefined,
  action: AppForm,
  room?: number,
) {
  const widget = useRef<TurnstileInstance | null>(null);
  const drawn = useRef(false);
  const [token, setToken] = useState<string>();
  // "asking": it wants something of the person, who may take their time.
  const [state, setState] = useState<"working" | "asking" | "failed">(
    "working",
  );
  const compact = useSmallCheck(room);

  // A script that is blocked or never answers reports nothing.
  const working = siteKey !== undefined && !token && state === "working";
  useEffect(() => {
    if (!working) return;
    const timer = setTimeout(() => setState("failed"), patienceMs);
    return () => clearTimeout(timer);
  }, [working]);

  return {
    token,
    /** Not done yet: the form's button waits for it. */
    waiting: siteKey !== undefined && !token && state !== "failed",
    /**
     * There is no check to do on this page. The form can still be sent, and
     * the backend answers.
     */
    missing: siteKey === undefined || state === "failed",
    /** A token works once: asks for the next one. */
    renew() {
      setToken(undefined);
      if (!drawn.current) return;
      setState("working");
      widget.current?.reset();
    },
    check: siteKey ? (
      <Turnstile
        ref={widget}
        siteKey={siteKey}
        options={{ action, size: compact ? "compact" : "normal" }}
        scriptOptions={{ onError: () => setState("failed") }}
        onWidgetLoad={() => {
          drawn.current = true;
        }}
        onBeforeInteractive={() => setState("asking")}
        onSuccess={(next) => {
          setToken(next);
          setState("working");
        }}
        onExpire={() => {
          setToken(undefined);
          setState("working");
        }}
        onError={() => {
          setToken(undefined);
          setState("failed");
        }}
        onUnsupported={() => setState("failed")}
      />
    ) : null,
  };
}
