import { ApiProblem } from "@/api/http";
import { fieldWords } from "@/storefront/phone";

/** What a refused change on the account page means for the customer. */
export function accountProblem(error: unknown): string {
  if (!(error instanceof ApiProblem))
    return "We could not reach the restaurant's site. Check your connection and try again.";
  if (error.status === 429)
    return "Too many tries. Please wait a little, then try again.";
  switch (error.code) {
    case "EMAIL_NOT_VERIFIED":
      return "Confirm your email address first: use the link in the email we sent you.";
    case "INVALID_CREDENTIALS":
    case "CURRENT_PASSWORD_INCORRECT":
      return "The current password is not right.";
    case "PASSWORD_TOO_SHORT":
      return "Use at least 8 characters for the new password.";
    case "PASSWORD_COMPROMISED":
      return "This password has appeared in a data leak elsewhere. Please choose another.";
    case "VALIDATION_FAILED":
      return (
        // The server's message is a rule for programmers: say it plainly.
        fieldWords(error.errors.find((one) => one.field)?.field)
      );
    default:
      break;
  }
  if (error.status === 401) return "The current password is not right.";
  if (error.status === 412 || error.status === 409)
    return "This was changed somewhere else a moment ago. Here is the latest: please make your change again.";
  return error.status >= 500
    ? "Something went wrong on our side. Please try again in a moment."
    : "That could not be saved. Please try again.";
}
