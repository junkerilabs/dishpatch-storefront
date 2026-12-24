import { useSyncExternalStore } from "react";
import { getProfile } from "./generated/endpoints/profile-controller/profile-controller";
import {
  csrf,
  login,
  logout,
  logoutEverywhere,
  refresh,
} from "./generated/endpoints/sign-in-controller/sign-in-controller";
import type { ProfileResponse } from "./generated/model";
import { ApiProblem, setAccessToken, setSessionHooks } from "./http";

/**
 * Who is signed in, in this browser tab. The access token lives only in
 * memory (in http.ts). What keeps a person signed in across page loads is the
 * backend's HttpOnly refresh cookie, which no script can read.
 */
export type Session =
  | { status: "loading" }
  | { status: "signedOut"; ended?: boolean }
  | { status: "signedIn"; profile: ProfileResponse };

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
type Message = { type: "token"; token: string } | { type: "signedOut" };
const channel =
  typeof BroadcastChannel === "undefined"
    ? undefined
    : new BroadcastChannel("dishpatch-session");
if (channel)
  channel.onmessage = ({ data }: MessageEvent<Message>) => {
    if (data.type === "signedOut") return drop(false);
    // The other tab may have signed in as someone else: read who it is.
    accept(data.token);
    void loadProfile().catch(() => {});
  };

let tokenAt = 0;
let onToken: (() => void) | undefined;
/**
 * Goes up on every sign-in and sign-out. An answer that was asked for before
 * the change belongs to the earlier session and is thrown away.
 */
let epoch = 0;

function accept(token: string | undefined) {
  setAccessToken(token);
  tokenAt = Date.now();
  onToken?.();
}

function drop(ended: boolean) {
  epoch += 1;
  setAccessToken(undefined);
  set({ status: "signedOut", ended });
}

async function loadProfile() {
  const asked = epoch;
  const { data } = await getProfile();
  if (asked === epoch) set({ status: "signedIn", profile: data });
}

/** The backend wants its CSRF cookie back in a header on every change. */
async function ensureCsrf() {
  if (!/(?:^|; )XSRF-TOKEN=/.test(document.cookie)) await csrf();
}

let renewing: Promise<boolean> | undefined;

/**
 * Gets a new access token with the refresh cookie. Everything waiting shares
 * one call, and so do other tabs: whichever tab holds the lock renews and
 * hands the token to the rest.
 */
export function renewSession() {
  renewing ??= renew().finally(() => {
    renewing = undefined;
  });
  return renewing;
}

async function renew() {
  const asked = Date.now();
  const refreshNow = async () => {
    const session = epoch;
    try {
      await ensureCsrf();
      const { data } = await refresh();
      // Signed out while this was on its way: the token is not wanted.
      if (!data.accessToken || session !== epoch) return false;
      accept(data.accessToken);
      channel?.postMessage({ type: "token", token: data.accessToken });
      return true;
    } catch {
      return false;
    }
  };
  const renewed = await underLock(refreshNow, async () => {
    // Another tab was renewing. Its token is on its way over the channel.
    if (tokenAt <= asked)
      await new Promise<void>((resolve) => {
        onToken = resolve;
        setTimeout(resolve, 500);
      });
    onToken = undefined;
    return tokenAt > asked || refreshNow();
  });
  // A role may have changed, or the account been disabled: read it again.
  if (renewed && state.status === "signedIn")
    void loadProfile().catch(() => {});
  return renewed;
}

/**
 * Runs `first` if no tab is renewing, and otherwise waits for that tab to
 * finish and runs `afterAnother`.
 */
async function underLock(
  first: () => Promise<boolean>,
  afterAnother: () => Promise<boolean>,
) {
  const name = "dishpatch-session-renewal";
  if (!navigator.locks) return first();
  let waited = true;
  const result = await navigator.locks.request(
    name,
    { ifAvailable: true },
    async (lock) => {
      if (!lock) return false;
      waited = false;
      return first();
    },
  );
  return waited ? navigator.locks.request(name, afterAnother) : result;
}

function endSession() {
  if (state.status !== "signedIn") return drop(false);
  drop(true);
  channel?.postMessage({ type: "signedOut" });
}

setSessionHooks({ renew: renewSession, end: endSession });

/** On page load: is there still a session behind the refresh cookie? */
export async function restoreSession() {
  if (state.status !== "loading") return;
  if (!(await renewSession())) return drop(false);
  await loadProfile().catch(() => drop(false));
}

/** Throws the backend's `ApiProblem` when the sign-in is refused. */
export async function signIn(
  credentials: { email: string; password: string },
  turnstileToken?: string,
) {
  await ensureCsrf();
  const { data } = await login(
    credentials,
    turnstileToken ? { "X-Turnstile-Token": turnstileToken } : undefined,
  );
  epoch += 1;
  accept(data.accessToken);
  if (data.accessToken)
    channel?.postMessage({ type: "token", token: data.accessToken });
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
  try {
    await ensureCsrf();
    await (everywhere ? logoutEverywhere() : logout());
  } catch (error) {
    // 401: there was no session left to end, which is what was asked for.
    if (!(error instanceof ApiProblem && error.status === 401)) throw error;
  }
  drop(false);
  channel?.postMessage({ type: "signedOut" });
}
