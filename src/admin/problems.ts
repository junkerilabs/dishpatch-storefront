import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { ApiProblem, NotSent } from "@/api/http";
import { platformName } from "@/lib/platform";

/** 412: the record changed after it was read. */
export function isEditConflict(error: unknown): error is ApiProblem {
  return error instanceof ApiProblem && error.status === 412;
}

export const EDIT_CONFLICT_TITLE = "Someone else changed this";
export const EDIT_CONFLICT_TEXT =
  "It was changed after you opened it. Load the newer version, then save again.";

/** What to tell staff. Chosen by status and code, never by the server's text. */
export function problemText(error: unknown): string {
  // An operator closed the question a change needs first (DS-106).
  if (error instanceof NotSent)
    return "Nothing was changed. This change needs a code and a reason.";
  if (!(error instanceof ApiProblem))
    return "The admin could not reach the server. Check your connection and try again.";
  if (error.status === 412)
    return `${EDIT_CONFLICT_TITLE}. ${EDIT_CONFLICT_TEXT}`;
  if (error.status === 428)
    return "This change was sent without its version. Reload and try again.";
  if (error.status === 429)
    return error.retryAfter
      ? `Too many attempts. Try again in ${waitText(error.retryAfter)}.`
      : "Too many attempts. Wait a little and try again.";
  if (error.code === "OPERATOR_ACCESS_ENDED")
    return "This operator session has ended. Nothing was changed.";
  if (error.code === "EXTRA_NOT_ON")
    return `This location does not have that yet. Ask ${platformName} to turn it on.`;
  if (error.code === "DEVICE_LIMIT_REACHED")
    return `This location can't have more devices. Unpair one, or ask ${platformName} for more.`;
  if (error.code === "PROGRAM_ALREADY_PAIRED")
    return "This location already has one of these. Unpair it first, then generate a new code.";
  if (error.status === 403) return "Your role does not allow this.";
  if (error.status === 404)
    return "This no longer exists. It may have been removed.";
  if (error.status === 401) return "Your session has ended. Sign in again.";
  if (error.code === "VALIDATION_FAILED")
    return "Some values were not accepted. Check the marked fields.";
  // Cash belongs in the drawer of a till, where there is one.
  if (error.code === "ORDER_NOT_PAID")
    return "This order is not paid yet. Take the payment at the till first, then try again.";
  if (error.status >= 500)
    return "The server had a problem. Try again, and quote the request ID if it keeps happening.";
  return error.message;
}

/** "45 seconds", "3 minutes": how long until another try is allowed. */
export function waitText(seconds: number) {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

/**
 * Puts the server's `errors[].field` on the form's inputs, and focuses the
 * first. Returns the messages for fields the form does not have, to show
 * above the form.
 */
export function applyFieldErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
  /** The server's names for fields the form calls something else. */
  renamed: Record<string, Path<T>> = {},
): string[] {
  if (!(error instanceof ApiProblem)) return [];
  const rest: string[] = [];
  let focused = false;
  for (const { field, message } of error.errors) {
    const text = message ?? "Not accepted";
    const name = fields.find(
      (known) => known === ((field && renamed[field]) ?? field),
    );
    if (name) {
      setError(
        name,
        { type: "server", message: text },
        { shouldFocus: !focused },
      );
      focused = true;
    } else rest.push(field ? `${field}: ${text}` : text);
  }
  return rest;
}
