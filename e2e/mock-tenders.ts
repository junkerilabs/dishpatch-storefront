// A location's own ways to pay in the stand-in backend (KAN-461). It follows
// the backend's CustomTenderController: whoever works there reads them, and
// managers and owners send the whole list to change it.
import type { Call } from "./mock-settings";

type Tender = { id?: string; name: string; shown: boolean };

let tenders: Tender[] = [];
let services: string[] = [];
let version = 0;

/** Each browser test starts with none. */
export function resetTenders() {
  tenders = [];
  services = [];
  version = 0;
}

/** Answers a call about them. False when the call is not one of these. */
export function tenderRoutes({
  route,
  role,
  header,
  body,
  send,
  refuse,
}: Call): boolean {
  const call = /^(GET|PUT) \/locations\/[^/]+\/custom-tenders$/.exec(route);
  if (!call) return false;
  if (call[1] === "PUT") {
    if (role === "STAFF") {
      refuse(403, "FORBIDDEN");
      return true;
    }
    if (header("if-match") !== `"${version}"`) {
      refuse(412, "PRECONDITION_FAILED");
      return true;
    }
    version += 1;
    const asked = JSON.parse(body) as {
      tenders: Tender[];
      services?: string[];
    };
    tenders = asked.tenders.map((one, index) => ({
      ...one,
      id:
        one.id ??
        `00000000-0000-4000-8000-${`${9000 + version * 100 + index}`.padStart(12, "0")}`,
    }));
    services = asked.services ?? services;
  }
  send(200, { tenders, services }, { ETag: `"${version}"` });
  return true;
}
