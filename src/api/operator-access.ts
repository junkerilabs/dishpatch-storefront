import { useSyncExternalStore } from "react";
import {
  endOperatorAccess,
  getOperatorAccess,
  stepUpOperatorAccess,
  takeOverOperatorAccess,
} from "./generated/endpoints/operator-access-controller/operator-access-controller";
import type {
  OperatorVisitResponse,
  OperatorVisitResponseRole,
  ProfileResponse,
} from "./generated/model";
import { ApiProblem, NotSent, setOperatorWindow } from "./http";
import { showOperator } from "./session";

/**
 * A Coneeko operator working inside this restaurant from the console
 * (DS-106), for up to an hour and under their own name.
 *
 * The console opens the admin in a new window and hands it a one-time code
 * with `postMessage`. This file takes that code from the console's exact
 * origin only, trades it for the operator's token, and keeps the token in
 * this window's memory: never in an address, in browser storage, in a log or
 * on the channel the staff tabs share. The window stays an operator's until
 * it is closed. When the session is over it shows nobody; it never becomes a
 * staff window.
 */

export type OperatorRole = OperatorVisitResponseRole;

export type OperatorAccess =
  /** A staff window, or not decided yet. */
  | { status: "none" }
  /** Waiting for the console's code, or trading it for the token. */
  | { status: "opening" }
  | { status: "refused"; why: Refusal }
  | {
      status: "active";
      operatorName: string;
      role: OperatorRole;
      expiresAt: string;
    }
  /** Over: the hour ran out, it was ended elsewhere, or the operator left. */
  | { status: "ended"; left: boolean };

export type Refusal =
  /** This site has no console origin set, so it takes no code at all. */
  | "notSetUp"
  /** The window was not opened by another window. */
  | "notOpened"
  /** The console sent no code in time. */
  | "noCode"
  /** The backend did not take the code: used already, or too old. */
  | "codeRefused"
  | "tooMany"
  | "failed";

/** What the admin tells the window that opened it, once it is listening. */
export const readyMessage = "dishpatch:operator-access:ready";
/** What the console answers with: `{ type, code }`. */
export const codeMessage = "dishpatch:operator-access:code";

/** The console opens this page; any admin page works after a reload. */
export const operatorEntryPath = "/admin/operator-access";

/** How long the window waits for the console's code. The code lives 60 seconds. */
const waitForCodeMs = 60_000;
/** How often the window asks whether the session was ended elsewhere. */
const checkEveryMs = 60_000;
/**
 * The backend counts a code as fresh for five minutes. A minute less here, so
 * a change is not refused over the time it took to send.
 */
const codeFreshMs = 4 * 60_000;

let state: OperatorAccess = { status: "none" };
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function set(next: OperatorAccess) {
  state = next;
  for (const listener of listeners) listener();
}

export function useOperatorAccess() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}

/** Only ever here. */
let token: string | undefined;
/** When the operator last entered an authenticator code in this window. */
let steppedUpAt = 0;
let expiry: ReturnType<typeof setTimeout> | undefined;
let checking: ReturnType<typeof setInterval> | undefined;

// A mark that this window was an operator's, so that a reload asks the
// console for a new code and never restores a staff session in its place.
// It says nothing else: no code and no token is ever stored.
const mark = "dishpatch-operator-window";

export function wasOperatorWindow() {
  try {
    return sessionStorage.getItem(mark) === "1";
  } catch {
    return false;
  }
}

function markWindow() {
  try {
    sessionStorage.setItem(mark, "1");
  } catch {
    // Storage is off. A reload then starts as any other window does.
  }
}

/**
 * The one way in. `consoleOrigin` is the site's setting
 * (`OPERATOR_CONSOLE_ORIGIN`), already checked to be one origin. Without it
 * no listener is added, so no code is taken from anyone.
 */
export function openOperatorAccess(consoleOrigin: string) {
  if (state.status !== "none") return;
  // First of all: from here on this window sends no staff token.
  setOperatorWindow({ token: () => token, before, refused, ended });
  showOperator(undefined);
  if (!consoleOrigin) return set({ status: "refused", why: "notSetUp" });
  const opener = window.opener as Window | null;
  if (!opener || opener === window)
    return set({ status: "refused", why: "notOpened" });

  set({ status: "opening" });
  const stop = () => {
    window.removeEventListener("message", onMessage);
    clearTimeout(timeout);
  };
  const onMessage = (event: MessageEvent<unknown>) => {
    // The exact origin, compared as a whole string, and the very window that
    // opened this one. A message from anywhere else is not looked at.
    if (event.origin !== consoleOrigin) return;
    if (event.source !== opener) return;
    const code = codeIn(event.data);
    if (!code) return;
    // One code a window. Anything sent later is ignored.
    stop();
    void takeOver(code);
  };
  const timeout = setTimeout(() => {
    stop();
    set({ status: "refused", why: "noCode" });
  }, waitForCodeMs);
  window.addEventListener("message", onMessage);
  try {
    // Addressed to the console's origin: a different opener receives nothing.
    opener.postMessage({ type: readyMessage }, consoleOrigin);
  } catch {
    stop();
    set({ status: "refused", why: "notOpened" });
  }
}

function codeIn(data: unknown) {
  if (typeof data !== "object" || data === null) return undefined;
  const { type, code } = data as { type?: unknown; code?: unknown };
  if (type !== codeMessage || typeof code !== "string") return undefined;
  return code.length > 0 && code.length <= 100 ? code : undefined;
}

async function takeOver(code: string) {
  try {
    // Sent without an Authorization header: this window holds no token yet.
    const { data } = await takeOverOperatorAccess({ code });
    if (!data.accessToken) throw new Error("No token");
    token = data.accessToken;
    const visit = await getOperatorAccess();
    if (!token) throw new Error("Ended");
    if (!show(visit.data, data.expiresAt)) throw new Error("Ended");
    markWindow();
    checking = setInterval(() => void check(), checkEveryMs);
    document.addEventListener("visibilitychange", onVisible);
  } catch (error) {
    token = undefined;
    const problem = error instanceof ApiProblem ? error : undefined;
    set({
      status: "refused",
      why:
        problem?.status === 422
          ? "codeRefused"
          : problem?.status === 429
            ? "tooMany"
            : "failed",
    });
  }
}

/** Shows who it is and until when, and stops at that time. */
function show(visit: OperatorVisitResponse, fallbackEnd?: string) {
  const expiresAt = visit.expiresAt ?? fallbackEnd ?? "";
  const operatorName = visit.operatorName || "Operator";
  const { role } = visit;
  clearTimeout(expiry);
  const left = Date.parse(expiresAt) - Date.now();
  // With no role named there is no telling what may be shown: nothing is.
  if (!role || Number.isNaN(left) || left <= 0) {
    ended();
    return false;
  }
  // setTimeout takes at most about 24 days. A session lasts an hour.
  expiry = setTimeout(ended, Math.min(left, 2 ** 31 - 1));
  const known =
    state.status === "active" &&
    state.operatorName === operatorName &&
    state.role === role;
  set({ status: "active", operatorName, role, expiresAt });
  // The screens start again only when the person or their role changed.
  if (!known) showOperator(operatorProfile(operatorName, role));
  return true;
}

/**
 * The operator as the admin's screens know a person. The backend gives an
 * operator's token the owner's role and then applies its own list of what
 * operators may call, so the screens treat them as an owner and
 * `permissions.ts` closes what that list leaves out.
 */
export function operatorProfile(
  operatorName: string,
  role: OperatorRole,
): ProfileResponse & { operator: OperatorRole } {
  return {
    id: "operator-access",
    name: operatorName,
    roles: ["OWNER"],
    managedLocationIds: [],
    operator: role,
  };
}

const onVisible = () => {
  if (document.visibilityState === "visible") void check();
};

/** Leaving in the console ends it here too. This is how the window learns. */
async function check() {
  if (state.status !== "active") return;
  try {
    const { data } = await getOperatorAccess();
    if (state.status === "active") show(data, state.expiresAt);
  } catch {
    // A 401 has already ended it. Anything else is asked again later.
  }
}

function finish(left: boolean) {
  token = undefined;
  steppedUpAt = 0;
  clearTimeout(expiry);
  clearInterval(checking);
  if (typeof document !== "undefined")
    document.removeEventListener("visibilitychange", onVisible);
  const unanswered = [question, ...queue.splice(0)];
  setQuestion(undefined);
  for (const asked of unanswered) asked?.stop(new NotSent());
  if (state.status !== "active") return;
  set({ status: "ended", left });
  showOperator(undefined);
}

function ended() {
  finish(false);
}

/**
 * Ends the session, here and in the console. Throws when the backend could
 * not be told, so the bar can say that the operator is still inside.
 */
export async function leaveOperatorAccess() {
  if (state.status !== "active") return;
  await endOperatorAccess();
  finish(true);
}

/**
 * Checks a fresh authenticator code. The backend answers a new token for the
 * same session, which replaces the earlier one.
 */
async function stepUp(code: string) {
  const { data } = await stepUpOperatorAccess({ code });
  if (!data.accessToken || state.status !== "active") throw new NotSent();
  token = data.accessToken;
  steppedUpAt = Date.now();
  const { operatorName, role } = state;
  if (data.expiresAt) show({ operatorName, role, expiresAt: data.expiresAt });
}

const segment = "[^/?]+";
const order = `/api/v1/orders/${segment}`;
const location = `/api/v1/locations/${segment}`;
const adminLocation = `/api/v1/admin/locations/${segment}`;
const menu = "/api/v1/menu";
/**
 * The changes the backend takes from an operator only with a code entered
 * just now and a reason: refunds, order status changes, archives, deletes,
 * starting Stripe setup and a new login for a printer. The list is
 * `OperatorAccessRules` in the backend (KAN-350, KAN-352, KAN-354, KAN-355,
 * KAN-408, KAN-409). A change missing
 * here is still asked for, after the backend refuses it once.
 */
const guarded: readonly [method: string, path: string][] = [
  ["POST", `${order}/refunds`],
  ["PATCH", `${order}/status`],
  ["DELETE", `/api/v1/admin/customer-accounts/${segment}`],
  ["DELETE", `${adminLocation}/announcements/${segment}`],
  ["DELETE", `${adminLocation}/delivery-zones/${segment}`],
  ["DELETE", `${adminLocation}/reservation-blocks/${segment}`],
  ["DELETE", `${location}/reviews/${segment}`],
  ["DELETE", `${location}/printers/${segment}`],
  ["POST", `${location}/printers/${segment}/broker-login`],
  ["POST", `${adminLocation}/payments/onboarding`],
  ["POST", `/api/v1/coupons/${segment}/archive`],
  ["POST", `${menu}/categories/${segment}/archive`],
  ["POST", `${menu}/items/${segment}/archive`],
  ["POST", `${menu}/modifier-groups/${segment}/archive`],
  ["POST", `${menu}/modifier-groups/${segment}/choices/${segment}/archive`],
];
const guardedPatterns = guarded.map(
  ([method, path]) => [method, new RegExp(`^${path}(?:\\?.*)?$`)] as const,
);

export function needsCodeAndReason(method: string, url: string) {
  const sent = method.toUpperCase();
  return guardedPatterns.some(
    ([method, pattern]) => method === sent && pattern.test(url),
  );
}

/** What the operator is asked before a guarded change is sent. */
export type OperatorQuestion = {
  /** Whether a new authenticator code is needed, or one was entered just now. */
  needsCode: boolean;
  /** The reason typed before, when the backend asked for a new code. */
  reason: string;
};
type Asked = OperatorQuestion & {
  go: (reason: string) => void;
  stop: (error: Error) => void;
};

let question: Asked | undefined;
const queue: Asked[] = [];
const questionListeners = new Set<() => void>();

function setQuestion(next: Asked | undefined) {
  question = next;
  for (const listener of questionListeners) listener();
}

/** The question on screen, if a change is waiting for its answer. */
export function useOperatorQuestion(): OperatorQuestion | undefined {
  return useSyncExternalStore(
    (listener) => {
      questionListeners.add(listener);
      return () => questionListeners.delete(listener);
    },
    () => question,
    () => question,
  );
}

/** One question at a time. A second change waits for the first one's answer. */
function ask(needsCode: boolean, reason = "") {
  return new Promise<string>((go, stop) => {
    const asked: Asked = { needsCode, reason, go, stop };
    if (question) queue.push(asked);
    else setQuestion(asked);
  });
}

/** The question on screen was answered or closed: the next one, if any. */
function nextQuestion() {
  const waiting = queue.shift();
  // A code entered for the change before counts for this one too.
  setQuestion(
    waiting && { ...waiting, needsCode: waiting.needsCode && !codeFresh() },
  );
}

const codeFresh = () => Date.now() - steppedUpAt < codeFreshMs;

/** The longest reason the backend takes. */
export const reasonMaxLength = 300;

/**
 * The dialog's answer. Checks the code first, when one was asked for, and
 * throws the backend's refusal so the dialog can show it and ask again.
 */
export async function answerOperatorQuestion(answer: {
  code?: string;
  reason: string;
}) {
  const asked = question;
  if (!asked) return;
  // One line, as the header must be.
  const reason = answer.reason.replace(/\s+/g, " ").trim();
  if (asked.needsCode) await stepUp(answer.code ?? "");
  if (question !== asked) return;
  nextQuestion();
  asked.go(reason);
}

/** The operator closed the dialog: the change is not sent. */
export function dismissOperatorQuestion() {
  const asked = question;
  if (!asked) return;
  nextQuestion();
  asked.stop(new NotSent());
}

const reasonHeader = (reason: string) => ({
  "X-Operator-Reason": encodeURIComponent(reason),
});

async function before(method: string, url: string) {
  if (state.status !== "active" || !needsCodeAndReason(method, url)) return {};
  const reason = await ask(!codeFresh());
  last = { key: `${method} ${url}`, reason };
  return reasonHeader(reason);
}

async function refused(problem: ApiProblem, method: string, url: string) {
  if (state.status !== "active") return undefined;
  if (problem.status === 403 && problem.code === "STEP_UP_REQUIRED") {
    // The code this window counted as fresh was not: ask for a new one.
    steppedUpAt = 0;
    return reasonHeader(await ask(true, lastReason(method, url)));
  }
  if (problem.status === 400 && problem.code === "OPERATOR_REASON_REQUIRED")
    return reasonHeader(await ask(!codeFresh()));
  return undefined;
}

// The reason just given for a change, so a refusal over the code does not
// make the operator type it twice. Kept for that one change only.
let last: { key: string; reason: string } | undefined;
function lastReason(method: string, url: string) {
  const reason = last?.key === `${method} ${url}` ? last.reason : "";
  last = undefined;
  return reason;
}
