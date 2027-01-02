import type { Problem } from "./generated/model";

/** Browser only. The access token stays in memory, never in localStorage. */
let accessToken: string | undefined;

export function setAccessToken(token: string | undefined) {
  // An operator's window never holds a staff token, whoever offers one.
  if (operatorWindow) return;
  accessToken = token;
}

/**
 * An operator working inside the restaurant from the console (DS-106). Their
 * token is kept by `operator-access.ts`, apart from the staff token above.
 */
export type OperatorWindow = {
  token: () => string | undefined;
  /**
   * Asked before every request. Answers the headers a change needs, after
   * asking the operator for them, or throws `NotSent`.
   */
  before: (method: string, url: string) => Promise<Record<string, string>>;
  /** The backend wants a code or a reason first. Headers to send it again with, or none. */
  refused: (
    problem: ApiProblem,
    method: string,
    url: string,
  ) => Promise<Record<string, string> | undefined>;
  /** The backend said the operator's token is no good any more. */
  ended: () => void;
};
let operatorWindow: OperatorWindow | undefined;

/**
 * Makes this window an operator's, for as long as the page lives. From here
 * on it sends only the operator's token: the staff token is forgotten, none
 * is accepted from another tab, and a 401 is never answered by renewing with
 * the staff refresh cookie.
 */
export function setOperatorWindow(operator: OperatorWindow) {
  operatorWindow = operator;
  accessToken = undefined;
}

export const isOperatorWindow = () => operatorWindow !== undefined;

/**
 * A change that was never sent, because the operator closed the question it
 * needs first. Nothing reached the backend.
 */
export class NotSent extends Error {
  constructor() {
    super("Not sent");
    this.name = "NotSent";
  }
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
 * `asGuest` sends the request without anyone's sign-in, for what the backend
 * takes from customers and guests alone, such as an order. Nobody is signed
 * out by it.
 */
type ApiOptions = RequestInit & { asGuest?: boolean };

/**
 * Every generated endpoint calls this. A 401 renews the session once and
 * sends the request again. A second 401 ends the session. A stream of events
 * is handed over unread, as its generated endpoint asks.
 */
export async function apiFetch<T>(
  url: string,
  { asGuest, ...options }: ApiOptions = {},
): Promise<T> {
  if (asGuest) return finish<T>(await exchange(url, options, undefined));
  if (!isServer && operatorWindow)
    return sendAsOperator<T>(operatorWindow, url, options);
  return send<T>(url, options, session?.epoch());
}

type Answer = {
  response: Response;
  data?: unknown;
  isJson: boolean;
  isStream?: boolean;
};

/** One request and its answer, read. `token` is whose request it is. */
async function exchange(
  url: string,
  options: RequestInit,
  token: string | undefined,
  more: Record<string, string> = {},
): Promise<Answer> {
  // An id from a page's address goes into the call's address as it is. One
  // that climbs out of its place would make this another call.
  if (/(^|\/)(\.|%2e){1,2}(\/|$)/i.test(url.split(/[?#]/)[0] ?? ""))
    throw new Error("This address is not valid.");
  const headers = new Headers(options.headers);
  if (isServer && serverHeaders)
    for (const [name, value] of Object.entries(await serverHeaders()))
      if (!headers.has(name)) headers.set(name, value);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  for (const [name, value] of Object.entries(more)) headers.set(name, value);
  // The browser calls its own origin, and proxy.ts forwards /api/v1.
  const origin = isServer ? process.env.API_ORIGIN : "";
  const ask = (csrf?: string) => {
    if (csrf) headers.set("X-XSRF-TOKEN", decodeURIComponent(csrf));
    return fetch(`${origin}${url}`, { ...options, headers });
  };
  const change = options.method !== undefined && options.method !== "GET";
  const csrf = change ? await csrfToken() : undefined;
  let response = await ask(csrf);
  // Safari can show a new cookie to the page a moment after the answer that
  // set it, so a visit's first change went out without the header. The backend
  // refuses that before doing anything, and by now the cookie is there.
  if (change && !isServer && !csrf && response.status === 403) {
    const late = readCsrfCookie();
    if (late) response = await ask(late);
  }
  if (headers.get("Accept") === "text/event-stream")
    return { response, isJson: false, isStream: true };
  // An Excel workbook is no text: read as one it would be broken.
  if (response.headers.get("Content-Type")?.includes("spreadsheetml"))
    return { response, data: await response.blob(), isJson: false };
  const text = await response.text();
  const isJson = /\bjson\b/.test(response.headers.get("Content-Type") ?? "");
  const data = text && isJson ? JSON.parse(text) : text || undefined;
  return { response, data, isJson };
}

const problemOf = ({ response, data, isJson }: Answer) =>
  new ApiProblem(isJson ? (data as Partial<Problem>) : {}, response);

function finish<T>(answer: Answer): T {
  if (answer.isStream) return answer.response as T;
  if (!answer.response.ok) throw problemOf(answer);
  const { data, response } = answer;
  return { data, status: response.status, headers: response.headers } as T;
}

/**
 * An operator's request. It carries the operator's token or none, never the
 * staff token. A 401 ends the operator's session: there is nothing to renew
 * it with, and the staff refresh cookie is not theirs to use.
 */
async function sendAsOperator<T>(
  operator: OperatorWindow,
  url: string,
  options: RequestInit,
): Promise<T> {
  const method = options.method ?? "GET";
  const ask = async (more: Record<string, string>) => {
    const token = operator.token();
    const answer = await exchange(url, options, token, more);
    if (answer.response.status === 401 && token) operator.ended();
    return answer;
  };
  let answer = await ask(await operator.before(method, url));
  if (!answer.response.ok && answer.response.status !== 401) {
    const again = await operator.refused(problemOf(answer), method, url);
    if (again) answer = await ask(again);
  }
  return finish<T>(answer);
}

/** `sentAs` is the session the request was first sent in; none on a repeat. */
async function send<T>(
  url: string,
  options: RequestInit,
  sentAs: number | undefined,
): Promise<T> {
  const answer = await exchange(
    url,
    options,
    isServer ? undefined : accessToken,
  );
  const { response } = answer;

  if (response.status === 401 && session && !signInPaths.test(url)) {
    // `renew` ends the session itself when the backend refuses the cookie.
    if (sentAs === undefined) session.end();
    // Never repeat one person's request as whoever signed in meanwhile.
    else if ((await session.renew()) && session.epoch() === sentAs)
      return send(url, options, undefined);
  }
  return finish<T>(answer);
}
