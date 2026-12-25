"use client";

import { useState } from "react";
import { Button, LinkButton } from "./button";

/**
 * Copies text and says so. When the browser refuses, it says that instead,
 * so nobody pastes something old.
 */
export function CopyButton({
  text,
  label,
  as = "link",
}: {
  text: string;
  /** "Copy value" */
  label: string;
  as?: "link" | "button";
}) {
  const [state, setState] = useState<"copied" | "failed">();
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  }
  const Control = as === "link" ? LinkButton : Button;
  return (
    <span className="inline-flex items-center gap-2">
      <Control
        {...(as === "button" ? { small: true } : {})}
        onClick={() => void copy()}
      >
        {label}
      </Control>
      <span role="status" className="text-[13px] font-semibold">
        {state === "copied" ? (
          <span className="text-oktx">Copied</span>
        ) : state === "failed" ? (
          <span className="text-badtx">
            Not copied. Select the text and copy it yourself.
          </span>
        ) : null}
      </span>
    </span>
  );
}
