"use client";

import { useEffect } from "react";
import { useBotCheck } from "@/lib/use-bot-check";
import type { AppCheckAnswer, AppForm } from "./forms";

declare global {
  interface Window {
    /** Set by the app's web view, and only there. */
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
}

/**
 * The bot check on its own, for a form of the restaurant's app: the check
 * only runs on the restaurant's own website, so the app shows this page
 * inside its form and hears here how it went. An ordinary browser has nobody
 * to tell, so opening the page there does nothing.
 */
export function AppCheck({
  form,
  turnstileSiteKey,
}: {
  form: AppForm;
  turnstileSiteKey?: string;
}) {
  // Nothing stands around the check here, so it needs only its own width.
  const { check, token, missing } = useBotCheck(turnstileSiteKey, form, 300);
  const off = check === null;
  const failed = missing && !off;
  useEffect(() => {
    const answer: AppCheckAnswer = token
      ? { type: "token", form, token }
      : { type: off ? "off" : failed ? "failed" : "waiting", form };
    window.ReactNativeWebView?.postMessage(JSON.stringify(answer));
  }, [form, token, failed, off]);

  return (
    <main className="grid justify-items-center gap-2 text-center">
      <h1 className="sr-only">Security check</h1>
      <p role="alert" className="m-0 text-[14px] empty:hidden">
        {failed && "The security check could not load."}
      </p>
      {failed ? (
        <button
          type="button"
          className="sf-btn sf-btn-o cursor-pointer"
          onClick={() => window.location.reload()}
        >
          Try again
        </button>
      ) : (
        check
      )}
    </main>
  );
}
