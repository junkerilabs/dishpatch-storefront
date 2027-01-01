// Which places' order emails bring orders in the stand-in backend (KAN-444).
// It follows the backend's EmailOrderSourceController: managers and owners
// read and change it, and a program of the location's reads it.
import type { Call } from "./mock-settings";

type Mode = "OFF" | "LIST_ONLY" | "LIVE";
type Sources = Record<
  "website" | "grubhub" | "doordash",
  { mode: Mode; since?: string }
>;

const none = (): Sources => ({
  website: { mode: "OFF" },
  grubhub: { mode: "OFF" },
  doordash: { mode: "OFF" },
});
let sources = none();
let version = 0;

/** Each browser test starts with every place off. */
export function resetEmailSources() {
  sources = none();
  version = 0;
}

/** Answers a call about them. False when the call is not one of these. */
export function emailSourceRoutes({
  route,
  role,
  header,
  body,
  send,
  refuse,
}: Call): boolean {
  const call = /^(GET|PUT) \/locations\/[^/]+\/email-order-sources$/.exec(
    route,
  );
  if (!call) return false;
  if (role === "STAFF") {
    refuse(403, "FORBIDDEN");
    return true;
  }
  if (call[1] === "PUT") {
    if (header("if-match") !== `"${version}"`) {
      refuse(412, "PRECONDITION_FAILED");
      return true;
    }
    version += 1;
    for (const [place, mode] of Object.entries(JSON.parse(body)) as [
      keyof Sources,
      Mode,
    ][])
      if (sources[place].mode !== mode)
        sources[place] = { mode, since: new Date().toISOString() };
  }
  send(200, sources, { ETag: `"${version}"` });
  return true;
}
