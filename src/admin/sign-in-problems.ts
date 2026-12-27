import { ApiProblem } from "@/api/http";
import { waitText } from "./problems";

export type SignInProblem =
  /** Shown under the password. The same words for a wrong email and a wrong password. */
  | { kind: "credentials"; text: string }
  /**
   * Shown above the form. `until` is when the next try is allowed, and `at`
   * is when the backend said so.
   */
  | { kind: "wait"; until: number | undefined; at: number }
  /** The backend wants the bot check before it looks at the password. */
  | { kind: "botCheck"; text: string | undefined }
  /** The password was right, and the account has a second step. */
  | { kind: "secondStep" }
  /** Shown under the code. The code was wrong, or its time ran out. */
  | { kind: "code" }
  | { kind: "other"; text: string; requestId?: string };

/** What a refused sign-in means, chosen by status and code. */
export function signInProblem(error: unknown, now = Date.now()): SignInProblem {
  if (!(error instanceof ApiProblem))
    return {
      kind: "other",
      text: "The admin could not reach the server. Check your connection and try again.",
    };
  if (error.status === 429)
    return {
      kind: "wait",
      at: now,
      until:
        error.retryAfter === undefined
          ? undefined
          : now + error.retryAfter * 1000,
    };
  if (error.code === "TURNSTILE_REQUIRED")
    return { kind: "botCheck", text: undefined };
  if (error.code === "TURNSTILE_FAILED")
    return {
      kind: "botCheck",
      text: "The check did not pass. Do it again, then sign in.",
    };
  if (error.code === "SECOND_FACTOR_REQUIRED") return { kind: "secondStep" };
  if (error.code === "INVALID_SECOND_FACTOR_CODE") return { kind: "code" };
  if (error.status === 401)
    return {
      kind: "credentials",
      text: "That email and password don’t match. Check both and try again.",
    };
  if (
    error.code === "STAFF_EMAIL_NOT_VERIFIED" ||
    error.code === "EMAIL_NOT_VERIFIED"
  )
    return {
      kind: "other",
      text: "Confirm your email address first. Use the link in the email we sent you, then sign in.",
    };
  if (error.code === "VALIDATION_FAILED")
    return {
      kind: "credentials",
      text: "Enter your email address and your password.",
    };
  return {
    kind: "other",
    text:
      error.status >= 500
        ? "The server had a problem. Try again in a moment."
        : "You could not be signed in. Try again.",
    requestId: error.requestId,
  };
}

/** "Too many tries. You can try again in 2 minutes." */
export function waitMessage(until: number | undefined, now = Date.now()) {
  if (until === undefined)
    return "Too many tries. Wait a little and try again.";
  const seconds = Math.ceil((until - now) / 1000);
  return seconds > 0
    ? `Too many tries. You can try again in ${waitText(seconds)}.`
    : "You can try again now.";
}
