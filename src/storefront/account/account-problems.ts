import { ApiProblem } from "@/api/http";
import { fieldWords } from "@/storefront/phone";

/** What a refused change on the account page means for the customer. */
export function accountProblem(error: unknown): string {
  if (!(error instanceof ApiProblem))
    return "Couldn't connect. Check your connection and try again.";
  if (error.status === 429) return "Too many attempts. Try again later.";
  switch (error.code) {
    case "EMAIL_NOT_VERIFIED":
      return "First confirm your email with the link we sent you.";
    case "INVALID_CREDENTIALS":
    case "CURRENT_PASSWORD_INCORRECT":
      return "Your current password is incorrect.";
    case "PASSWORD_TOO_SHORT":
      return "Use at least 8 characters.";
    case "PASSWORD_COMPROMISED":
      return "This password has appeared in a data leak. Choose another.";
    case "VALIDATION_FAILED":
      return (
        // The server's message is a rule for programmers: say it plainly.
        fieldWords(error.errors.find((one) => one.field)?.field)
      );
    default:
      break;
  }
  if (error.status === 401) return "Your current password is incorrect.";
  if (error.status === 412 || error.status === 409)
    return "This was just changed elsewhere. Check the latest version and try again.";
  return error.status >= 500
    ? "Something went wrong. Please try again in a moment."
    : "Your change couldn't be saved. Please try again.";
}
