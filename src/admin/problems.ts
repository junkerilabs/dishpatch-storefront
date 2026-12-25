import { ApiProblem } from "@/api/http";

/** What to tell staff. Chosen by status and code, never by the server's text. */
export function problemText(error: unknown): string {
  if (!(error instanceof ApiProblem))
    return "The admin could not reach the server. Check your connection and try again.";
  if (error.status === 412)
    return "Someone else changed this after you opened it. Reload to see the latest version, then make your change again.";
  if (error.status === 428)
    return "This change was sent without its version. Reload and try again.";
  if (error.status === 429)
    return error.retryAfter
      ? `Too many attempts. Try again in ${waitText(error.retryAfter)}.`
      : "Too many attempts. Wait a little and try again.";
  if (error.status === 403) return "Your role does not allow this.";
  if (error.status === 404)
    return "This no longer exists. It may have been removed.";
  if (error.status === 401) return "Your session has ended. Sign in again.";
  if (error.code === "VALIDATION_FAILED")
    return "Some values were not accepted. Check the marked fields.";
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
