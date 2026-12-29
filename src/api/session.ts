import { useSyncExternalStore } from "react";
import { confirmAuthenticatorSetup } from "./generated/endpoints/authenticator-controller/authenticator-controller";
import { getProfile } from "./generated/endpoints/profile-controller/profile-controller";
import {
  changePassword,
  login,
  logout,
  logoutEverywhere,
  refresh,
} from "./generated/endpoints/sign-in-controller/sign-in-controller";
import type { ProfileResponse, TokenResponse } from "./generated/model";
import {
  ApiProblem,
  isOperatorWindow,
  setAccessToken,
  setSessionHooks,
} from "./http";

/**
 * Who is signed in, in this browser tab. The access token lives only in
 * memory (in http.ts). What keeps a person signed in across page loads is the
 * backend's HttpOnly refresh cookie, which no script can read.
 */
export type Session =
  | { status: "loading" }
  | { status: "signedOut"; ended?: boolean }
  | {
      status: "signedIn";
      profile: ProfileResponse;
      /**
       * The restaurant asks everyone for a sign-in code and this person has
       * no code app yet. Until they set one up, the backend opens nothing
       * but their own account to them.
       */
      codeAppNeeded?: boolean;
    };

let state: Session = { status: "loading" };
const listeners = new Set<() => void>();

function set(next: Session) {
  state = next;
  for (const listener of listeners) listener();
}

export function useSession() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => state,
  );
}

// Other tabs of the same site. A message never leaves the browser.
type Message =
  | { type: "token"; token: string; signIn: boolean; codeAppNeeded: boolean }
  | { type: "signedOut" };
const channel =
  typeof BroadcastChannel === "undefined"
    ? undefined
    : new BroadcastChannel("dishpatch-session");
if (channel)
  channel.onmessage = ({ data }: MessageEvent<Message>) => {
    // An operator's window is no part of the staff session: a staff member
    // signing in or out in another tab changes nothing here.
    if (isOperatorWindow()) return;
    if (data.type === "signedOut") return drop(false);
    // A sign-in there starts a new session here too: anything still on its
    // way for the earlier one is thrown away. Then read who it is.
    if (data.signIn) epoch += 1;
    accept(data.token, data.codeAppNeeded);
    void loadProfile().catch(() => {});
  };

/** Hands the token this tab just got to the other tabs. */
function tellOtherTabs(token: string, signIn: boolean) {
  channel?.postMessage({ type: "token", token, signIn, codeAppNeeded });
}

let tokenAt = 0;
let onToken: (() => void) | undefined;
/**
 * Goes up on every sign-in and sign-out. An answer that was asked for before
 * the change belongs to the earlier session and is thrown away.
 */
let epoch = 0;
/** The backend refused the refresh cookie: there is no session behind it. */
let gone = false;
/** What the backend said about the current token's person. */
let codeAppNeeded = false;

function accept(token: string | undefined, needsCodeApp = false) {
  // A token that was just given means there is a session behind it.
  if (token) gone = false;
  codeAppNeeded = needsCodeApp;
  setAccessToken(token);
  tokenAt = Date.now();
  onToken?.();
}

function drop(ended: boolean) {
  epoch += 1;
  setAccessToken(undefined);
  set({ status: "signedOut", ended });
}

function show(profile: ProfileResponse) {
  set({
    status: "signedIn",
    profile,
    ...(codeAppNeeded ? { codeAppNeeded } : {}),
  });
}

async function loadProfile() {
  const asked = epoch;
  const { data } = await getProfile();
  if (asked === epoch) show(data);
}

type Renewal = "renewed" | "refused" | "failed";
let renewing: Promise<Renewal> | undefined;
const lockName = "dishpatch-session";

/**
 * Gets a new access token with the refresh cookie. Everything waiting shares
 * one call, and so do other tabs: whichever tab holds the lock renews and
 * hands the token to the rest. "refused" means the backend said the cookie is
 * no good, which ends the session. "failed" means it could not be asked.
 */
function renewOnce() {
  renewing ??= renew().finally(() => {
    renewing = undefined;
  });
  return renewing;
}

export async function renewSession() {
  // The staff refresh cookie is never used on an operator's behalf.
  if (isOperatorWindow()) return false;
  const result = await renewOnce();
  if (result === "refused") endSession();
  return result === "renewed";
}

async function renew(): Promise<Renewal> {
  const asked = Date.now();
  const askedIn = epoch;
  const refreshNow = async (): Promise<Renewal> => {
    const session = epoch;
    try {
      const { data } = await refresh();
      // Signed out or in again while this was on its way: not wanted.
      if (!data.accessToken || session !== epoch) return "failed";
      accept(data.accessToken, data.secondFactorSetupRequired);
      tellOtherTabs(data.accessToken, false);
      return "renewed";
    } catch (error) {
      if (!(error instanceof ApiProblem && error.status === 401))
        return "failed";
      gone = session === epoch;
      return gone ? "refused" : "failed";
    }
  };
  const result = await underLock(refreshNow, async () => {
    // Another tab was renewing. Its token is on its way over the channel.
    if (tokenAt <= asked)
      await new Promise<void>((resolve) => {
        onToken = resolve;
        setTimeout(resolve, 500);
      });
    onToken = undefined;
    // Someone signed in or out while this waited: not the same session.
    if (epoch !== askedIn) return "failed";
    return tokenAt > asked ? "renewed" : refreshNow();
  });
  // A role may have changed, or the account been disabled: read it again.
  if (result === "renewed" && state.status === "signedIn")
    void loadProfile().catch(() => {});
  return result;
}

/**
 * Runs `first` if no tab is renewing or signing in, and otherwise waits for
 * that tab to finish and runs `afterAnother`.
 */
async function underLock(
  first: () => Promise<Renewal>,
  afterAnother: () => Promise<Renewal>,
) {
  if (!navigator.locks) return first();
  let waited = true;
  const result = await navigator.locks.request(
    lockName,
    { ifAvailable: true },
    async (lock): Promise<Renewal> => {
      if (!lock) return "failed";
      waited = false;
      return first();
    },
  );
  return waited ? navigator.locks.request(lockName, afterAnother) : result;
}

function endSession() {
  if (state.status !== "signedIn") return drop(false);
  drop(true);
  channel?.postMessage({ type: "signedOut" });
}

setSessionHooks({
  renew: renewSession,
  end: endSession,
  epoch: () => epoch,
});

/** On page load: is there still a session behind the refresh cookie? */
export async function restoreSession(ask = true) {
  if (state.status !== "loading" || isOperatorWindow()) return;
  // The caller knows there is no session to ask the backend about.
  if (!ask) return drop(false);
  if ((await renewOnce()) !== "renewed") return drop(false);
  await loadProfile().catch(() => drop(false));
}

/**
 * In an operator's window (DS-106) the person the screens see is the
 * operator, or nobody once their session is over. It is set by
 * `operator-access.ts` and never by a sign-in, a renewal or another tab.
 */
export function showOperator(profile: ProfileResponse | undefined) {
  if (!isOperatorWindow()) return;
  epoch += 1;
  set(profile ? { status: "signedIn", profile } : { status: "signedOut" });
}

/**
 * Throws the backend's `ApiProblem` when the sign-in is refused. `code` is the
 * second step: the authenticator app's code, or a recovery code.
 */
export async function signIn(
  credentials: { email: string; password: string; code?: string },
  turnstileToken?: string,
) {
  // Under the renewal lock: a renewal for the earlier session, here or in
  // another tab, cannot finish across the sign-in.
  const run = async () => {
    const { data } = await login(
      credentials,
      turnstileToken ? { "X-Turnstile-Token": turnstileToken } : undefined,
    );
    epoch += 1;
    gone = false;
    accept(data.accessToken, data.secondFactorSetupRequired);
    if (data.accessToken) tellOtherTabs(data.accessToken, true);
  };
  await (navigator.locks ? navigator.locks.request(lockName, run) : run());
  await loadProfile();
}

/**
 * Signs out of this browser, or of every device. The person stays signed in
 * here until the backend has withdrawn the refresh cookie: forgetting the
 * token alone would look like a sign-out and undo itself on the next reload.
 * Throws when the backend could not be told, so the screen can say so.
 */
export async function signOut(everywhere = false) {
  // A renewal on its way would sign this tab back in afterwards.
  await renewing;
  // Decided afresh for this attempt, not left over from an earlier one.
  gone = false;
  try {
    await (everywhere ? logoutEverywhere() : logout());
  } catch (error) {
    // A 401 alone proves nothing: a lapsed access token gets one too. Only
    // the backend refusing the refresh cookie, during this attempt, means
    // the session is over.
    const refused = error instanceof ApiProblem && error.status === 401 && gone;
    if (!refused) throw error;
  }
  drop(false);
  channel?.postMessage({ type: "signedOut" });
}

/** The account page changed the profile: show the new one everywhere. */
export function profileChanged(profile: ProfileResponse) {
  if (state.status === "signedIn") show(profile);
}

/**
 * After a change that ends every other session of the person, the backend
 * gives this browser a new one. Its token replaces the old one here and in
 * the other tabs.
 */
function replaceToken({
  accessToken,
  secondFactorSetupRequired,
}: Pick<TokenResponse, "accessToken" | "secondFactorSetupRequired">) {
  if (!accessToken) return;
  accept(accessToken, secondFactorSetupRequired);
  tellOtherTabs(accessToken, false);
}

/**
 * Changes the password, and signs the person out on their other devices.
 * Throws the backend's `ApiProblem` when it is refused.
 */
export async function changeOwnPassword(request: {
  currentPassword: string;
  newPassword: string;
}) {
  const { data } = await changePassword(request);
  replaceToken(data);
}

/**
 * Turns the person's code app on with its first code, and signs them out on
 * their other devices. Returns the recovery codes, which the backend gives
 * only this once: they are handed to the screen and kept nowhere. The session
 * is not shown anew, so the screen that shows them stays. Throws the backend's
 * `ApiProblem` when it is refused.
 */
export async function turnOnCodeApp(code: string) {
  const { data } = await confirmAuthenticatorSetup({ code });
  replaceToken(data);
  return data.recoveryCodes ?? [];
}
