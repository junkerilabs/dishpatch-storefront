import { ApiProblem } from "@/api/http";
import { fieldWords } from "@/storefront/phone";

export type ContactField = "name" | "email" | "phone" | "message";
export type ContactProblem = {
  text: string;
  field?: ContactField;
  /** The backend wants the bot check done (again). */
  botCheck?: boolean;
};

const fields: ContactField[] = ["name", "email", "phone", "message"];

/** What a refused message means for the guest. Their words stay in the form. */
export function contactProblem(error: unknown): ContactProblem {
  if (!(error instanceof ApiProblem))
    return {
      text: "Couldn't connect. Your message is still here. Check your connection and send it again.",
    };
  if (error.status === 429) {
    const seconds = error.retryAfter;
    const minutes = seconds === undefined ? undefined : Math.ceil(seconds / 60);
    return {
      text:
        minutes === undefined
          ? "Too many messages sent. Try again later."
          : `Too many messages sent. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
    };
  }
  if (error.code === "TURNSTILE_REQUIRED")
    return {
      text: "Complete the security check below, then try again.",
      botCheck: true,
    };
  if (error.code === "TURNSTILE_FAILED")
    return {
      text: "The security check failed. Please try it again.",
      botCheck: true,
    };
  if (error.status === 404)
    return {
      text: "This location isn't taking messages right now. Please call the restaurant.",
    };
  if (error.status === 400 || error.code === "VALIDATION_FAILED") {
    const first = error.errors.find((one) => one.field) ?? error.errors[0];
    return {
      // The server's message is a rule for programmers: say it plainly.
      text: first?.field
        ? fieldWords(first.field)
        : "Please check what you entered.",
      field: fields.find((name) => name === first?.field),
    };
  }
  return {
    text:
      error.status >= 500
        ? "Something went wrong. Your message is still here. Send it again in a moment."
        : "Your message couldn't be sent. Please try again.",
  };
}
