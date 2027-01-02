"use client";

import type { ComponentProps, ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button, type ButtonVariant } from "./button";
import { ProblemNotice } from "./problem-notice";

/**
 * Asks before an action that stops something. It says what stops, and the
 * button names the action. A refusal is shown inside it.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  fields,
  action,
  busyAction,
  variant = "danger",
  busy,
  disabled = false,
  error,
  errorTitle,
  finalFocus,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  /** What happens, in plain words, where the title does not say it all. */
  children?: ReactNode;
  /** Anything to fill in before confirming, below the words. */
  fields?: ReactNode;
  /** "Archive location" */
  action: string;
  /** "Archiving…" */
  busyAction: string;
  variant?: ButtonVariant;
  busy: boolean;
  disabled?: boolean;
  error?: unknown;
  errorTitle?: string;
  /** Where the keyboard goes when the button that opened it may be gone. */
  finalFocus?: ComponentProps<typeof DialogContent>["finalFocus"];
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        finalFocus={finalFocus}
        className="gap-4 rounded-lg p-5 text-[15px] sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="font-heading text-xl leading-[1.08] font-extrabold tracking-[-0.025em]">
            {title}
          </DialogTitle>
          {children ? (
            <DialogDescription
              render={<div />}
              className="text-ink2 grid gap-2 text-sm"
            >
              {children}
            </DialogDescription>
          ) : null}
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            onConfirm();
          }}
        >
          {error ? <ProblemNotice error={error} title={errorTitle} /> : null}
          {fields}
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" variant={variant} disabled={busy || disabled}>
              {busy ? busyAction : action}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
