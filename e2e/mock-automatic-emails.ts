// The emails a restaurant sends by itself, in the stand-in backend (KAN-515).
// It follows the backend's AutomaticEmailController: owners only, each email
// off until it is switched on, and a version on every change.
import type {
  AutomaticEmailRequest,
  AutomaticEmailResponse,
} from "../src/api/generated/model";
import type { Call } from "./mock-settings";

const at = "/admin/automatic-emails";
const seed = (): AutomaticEmailResponse[] => [
  {
    kind: "WIN_BACK",
    enabled: true,
    enabledAt: "2026-11-02T15:00:00Z",
    subject: "We miss you at Demo Kitchen",
    message: "It has been a while. Here is something for your next order.",
    offer: "PERCENT_OFF",
    percentOff: "15.00",
    minimumOrder: "20.00",
    validDays: 14,
    afterCount: 30,
    remind: false,
    includePast: false,
    dishGone: false,
    sent: 1284,
    codesUsed: 96,
    sales: [{ amount: "3204.50", currency: "USD" }],
    version: 2,
  },
  {
    kind: "BIRTHDAY",
    enabled: false,
    subject: "A birthday treat from Demo Kitchen",
    message: "Happy birthday! Here is a treat for you.",
    offer: "FREE_DISH",
    validDays: 14,
    afterCount: 7,
    remind: false,
    includePast: false,
    dishGone: false,
    sent: 0,
    codesUsed: 0,
    sales: [],
    version: 0,
  },
  {
    kind: "WELCOME",
    enabled: false,
    subject: "Thank you for your first order at Demo Kitchen",
    message: "Thank you for ordering with us.",
    offer: "NONE",
    validDays: 30,
    afterCount: 1,
    remind: false,
    includePast: false,
    dishGone: false,
    sent: 0,
    codesUsed: 0,
    sales: [],
    version: 0,
  },
  {
    kind: "THANK_YOU",
    enabled: false,
    subject: "Thank you from Demo Kitchen",
    message: "You keep coming back. Thank you.",
    offer: "NONE",
    validDays: 30,
    afterCount: 5,
    remind: false,
    includePast: false,
    dishGone: false,
    sent: 0,
    codesUsed: 0,
    sales: [],
    version: 0,
  },
];
let emails = seed();

export const resetAutomaticEmails = () => {
  emails = seed();
};

/** What guests get for their birthday while that email is on. */
export const birthdayTreat = () =>
  emails.some((one) => one.kind === "BIRTHDAY" && one.enabled)
    ? { treat: "A free Chicken momo" }
    : {};

const escaped = (text: string) =>
  text.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`);

/** Answers a call about these emails, or leaves it to the next one. */
export function automaticEmailRoutes(call: Call): boolean {
  const { route, method, role, body, header, send, refuse } = call;
  const [, path] = route.split(" ");
  if (!path.startsWith(at)) return false;
  if (role !== "OWNER") {
    refuse(403, "FORBIDDEN");
    return true;
  }
  const [kind, act] = path.slice(at.length + 1).split("/");
  if (!kind) {
    send(200, { readers: 412, guestEmailsOff: false, emails });
    return true;
  }
  const email = emails.find((one) => one.kind === kind);
  const asked = JSON.parse(body || "{}") as AutomaticEmailRequest;
  if (!email) refuse(404, "NOT_FOUND");
  else if (act === "preview")
    send(200, {
      from: "Demo Kitchen",
      subject: asked.subject,
      html: `<!doctype html><html lang="en"><head><title>Offer</title></head><body style="font-family:sans-serif;color:#222"><h1>${escaped(asked.subject)}</h1><p>${escaped(asked.message)}</p>${asked.offer === "NONE" ? "" : "<p>Your code: YOURCODE</p>"}</body></html>`,
      text: asked.message,
    });
  else if (act === "test-emails") send(200, { sentTo: "owner@demo.example" });
  else if (method === "PUT") {
    if (header("if-match") !== `"${email.version}"`)
      refuse(412, "PRECONDITION_FAILED");
    else if (asked.enabled && asked.offer === "FREE_DISH" && !asked.freeItemId)
      refuse(422, "AUTOMATIC_EMAIL_NEEDS_OFFER");
    else {
      for (const field of [
        "percentOff",
        "amountOff",
        "freeItemId",
        "minimumOrder",
      ] as const)
        delete email[field];
      Object.assign(email, asked, { version: (email.version ?? 0) + 1 });
      send(200, email, { ETag: `"${email.version}"` });
    }
  } else refuse(405, "METHOD_NOT_ALLOWED");
  return true;
}
