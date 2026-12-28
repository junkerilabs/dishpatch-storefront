import { ApiProblem } from "@/api/http";
import { fieldWords } from "@/storefront/phone";

/**
 * A path on this site to go back to after signing in, or the home page. The
 * value is read the way a browser would read it, and what is checked and
 * returned is that reading, so nothing that resolves to another site passes.
 */
export function returnPath(next: string | null | undefined) {
  if (!next?.startsWith("/")) return "/";
  const base = "http://site.invalid";
  let url: URL;
  try {
    url = new URL(next, base);
  } catch {
    return "/";
  }
  if (
    url.origin !== base ||
    url.pathname.startsWith("//") ||
    url.pathname.includes("\\") ||
    url.pathname === "/sign-in" ||
    url.pathname === "/register"
  )
    return "/";
  return `${url.pathname}${url.search}${url.hash}`;
}

export type AuthProblem = {
  text: string;
  /** Which field it is about, if one. */
  field?: "email" | "password" | "name";
  /** The backend wants the bot check done (again). */
  botCheck?: boolean;
  requestId?: string;
};

const wait = (problem: ApiProblem) => {
  const seconds = problem.retryAfter;
  if (seconds === undefined)
    return "Too many tries. Please wait a little, then try again.";
  const minutes = Math.ceil(seconds / 60);
  return seconds < 60
    ? `Too many tries. You can try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`
    : `Too many tries. You can try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
};

/** What a refused sign-in or registration means for the guest. */
export function authProblem(
  error: unknown,
  doing: "signIn" | "register",
): AuthProblem {
  if (!(error instanceof ApiProblem))
    return {
      text: "We could not reach the restaurant's site. Check your connection and try again.",
    };
  if (error.status === 429) return { text: wait(error) };
  if (error.code === "TURNSTILE_REQUIRED")
    return {
      text: "Please complete the check below, then try again.",
      botCheck: true,
    };
  if (error.code === "TURNSTILE_FAILED")
    return {
      text: "The check did not pass. Please do it again.",
      botCheck: true,
    };
  if (error.code === "PASSWORD_TOO_SHORT")
    return { text: "Use at least 8 characters.", field: "password" };
  if (error.code === "PASSWORD_COMPROMISED")
    return {
      text: "This password has appeared in a data leak elsewhere. Please choose another.",
      field: "password",
    };
  if (doing === "signIn" && error.status === 401)
    return {
      // The same words for a wrong email and a wrong password.
      text: "That email and password don’t match. Check both and try again.",
      field: "password",
    };
  if (error.code === "EMAIL_NOT_VERIFIED")
    return {
      text: "Confirm your email address first: use the link in the email we sent you. Then sign in.",
    };
  if (error.code === "VALIDATION_FAILED") {
    const first = error.errors.find((one) => one.field);
    const field = (["email", "password", "name"] as const).find(
      (name) => name === first?.field,
    );
    return {
      text:
        // The server's message is a rule for programmers: say it plainly.
        (first?.field && field ? fieldWords(first.field) : undefined) ??
        (doing === "signIn"
          ? "Enter your email address and your password."
          : "Check your name, email address and password."),
      field,
    };
  }
  return {
    text:
      error.status >= 500
        ? "Something went wrong on our side. Please try again in a moment."
        : doing === "signIn"
          ? "You could not be signed in. Please try again."
          : "The account could not be created. Please try again.",
    requestId: error.requestId,
  };
}
