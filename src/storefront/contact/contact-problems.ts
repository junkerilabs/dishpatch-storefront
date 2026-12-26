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
      text: "We could not reach the restaurant's site. Your message is still here: check your connection and send it again.",
    };
  if (error.status === 429) {
    const seconds = error.retryAfter;
    const minutes = seconds === undefined ? undefined : Math.ceil(seconds / 60);
    return {
      text:
        minutes === undefined
          ? "Too many messages were sent from here. Please wait a little, then send it again."
          : `Too many messages were sent from here. You can send it again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
    };
  }
  if (error.code === "TURNSTILE_REQUIRED")
    return {
      text: "Please complete the check below, then send it again.",
      botCheck: true,
    };
  if (error.code === "TURNSTILE_FAILED")
    return {
      text: "The check did not pass. Please do it again.",
      botCheck: true,
    };
  if (error.status === 404)
    return {
      text: "This location does not take messages here right now. Please call the restaurant.",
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
        ? "Something went wrong on our side. Your message is still here: please send it again in a moment."
        : "The message could not be sent. Please try again.",
  };
}
