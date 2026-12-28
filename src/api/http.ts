import type { Problem } from "./generated/model";

/** Browser only. The access token stays in memory, never in localStorage. */
let accessToken: string | undefined;

export function setAccessToken(token: string | undefined) {
  accessToken = token;
}

/** A backend refusal. Branch on `code`, never on the message. */
export class ApiProblem extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly errors: NonNullable<Problem["errors"]>;
  readonly requestId: string | undefined;
  /** Seconds to wait before trying again, from `Retry-After` on a 429 or 503. */
  readonly retryAfter: number | undefined;
  /** Anything else the backend said, such as which dish a refusal is about. */
  readonly extra: Readonly<Record<string, unknown>>;

  constructor(problem: Partial<Problem>, response: Response) {
    super(problem.title ?? `HTTP ${response.status}`);
    this.name = "ApiProblem";
    this.status = response.status;
    this.code = problem.code;
    this.errors = problem.errors ?? [];
    this.requestId =
      problem.requestId ?? response.headers.get("X-Request-Id") ?? undefined;
    this.retryAfter = retryAfterSeconds(response.headers.get("Retry-After"));
    this.extra = problem as Record<string, unknown>;
  }

  /** 412: someone else changed the record since it was read. */
  get isStale() {
    return this.status === 412;
  }
}

/** `Retry-After` is a number of seconds or an HTTP date. */
function retryAfterSeconds(value: string | null) {
  if (!value) return undefined;
  const seconds = /^\d+$/.test(value)
    ? Number(value)
    : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Number.isNaN(seconds) ? undefined : Math.max(0, seconds);
}

const isServer = typeof window === "undefined";

/**
 * What `session.ts` does when the backend says the token is no good. `end` is
 * for a token that was just renewed and is refused all the same.
 */
type SessionHooks = {
  renew: () => Promise<boolean>;
  end: () => void;
  /** Changes on every sign-in and sign-out. */
  epoch: () => number;
};
let session: SessionHooks | undefined;

export function setSessionHooks(hooks: SessionHooks | undefined) {
  session = hooks;
}

/**
 * Signing in and renewing answer 401 for their own reasons. Everything else,
 * signing out included, renews a lapsed token and is sent again.
 */
const signInPaths = /\/auth\/(login|refresh|csrf)(?:\?|$)/;

/**
 * On the server there is no proxy in front of the call, so the request itself
 * says which restaurant it is for. `server.ts` sets this.
 */
let serverHeaders: (() => Promise<Record<string, string>>) | undefined;

export function setServerHeaders(provider: typeof serverHeaders) {
  serverHeaders = provider;
}

/**
 * No other subdomain can plant a `__Host-` cookie, so that one decides. The
 * old name is for a backend that sets only it, and for plain-HTTP localhost,
 * where a browser may drop a `__Host-` cookie.
 */
const readCsrfCookie = () =>
  document.cookie.match(/(?:^|; )__Host-XSRF-TOKEN=([^;]*)/)?.[1] ??
  document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/)?.[1];
let csrfAsked: Promise<unknown> | undefined;

/**
 * Spring Security's single-page-app setup: read the cookie, send the header.
 * The backend wants it on every change, a guest's cart check included, so
 * the first change of a visit fetches the cookie.
 */
async function csrfToken() {
  if (isServer) return undefined;
  if (!readCsrfCookie()) {
    csrfAsked ??= fetch("/api/v1/auth/csrf").finally(() => {
      csrfAsked = undefined;
    });
    await csrfAsked.catch(() => {});
  }
  return readCsrfCookie();
}

/**
 * Every generated endpoint calls this. A 401 renews the session once and
 * sends the request again. A second 401 ends the session.
 */
export function apiFetch<T>(url: string, options: RequestInit = {}) {
  return send<T>(url, options, session?.epoch());
}

/** `sentAs` is the session the request was first sent in; none on a repeat. */
async function send<T>(
  url: string,
  options: RequestInit,
  sentAs: number | undefined,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (isServer && serverHeaders)
    for (const [name, value] of Object.entries(await serverHeaders()))
      if (!headers.has(name)) headers.set(name, value);
  if (!isServer && accessToken)
    headers.set("Authorization", `Bearer ${accessToken}`);
  if (options.method && options.method !== "GET") {
    const csrf = await csrfToken();
    if (csrf) headers.set("X-XSRF-TOKEN", decodeURIComponent(csrf));
  }

  // The browser calls its own origin, and proxy.ts forwards /api/v1.
  const origin = isServer ? process.env.API_ORIGIN : "";
  const response = await fetch(`${origin}${url}`, { ...options, headers });
  const text = await response.text();
  const isJson = /\bjson\b/.test(response.headers.get("Content-Type") ?? "");
  const data = text && isJson ? JSON.parse(text) : text || undefined;

  if (response.status === 401 && session && !signInPaths.test(url)) {
    // `renew` ends the session itself when the backend refuses the cookie.
    if (sentAs === undefined) session.end();
    // Never repeat one person's request as whoever signed in meanwhile.
    else if ((await session.renew()) && session.epoch() === sentAs)
      return send(url, options, undefined);
  }
  if (!response.ok) throw new ApiProblem(isJson ? data : {}, response);
  return { data, status: response.status, headers: response.headers } as T;
}
