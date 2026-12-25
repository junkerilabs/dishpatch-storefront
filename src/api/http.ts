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

  constructor(problem: Partial<Problem>, response: Response) {
    super(problem.title ?? `HTTP ${response.status}`);
    this.name = "ApiProblem";
    this.status = response.status;
    this.code = problem.code;
    this.errors = problem.errors ?? [];
    this.requestId =
      problem.requestId ?? response.headers.get("X-Request-Id") ?? undefined;
  }
}

const isServer = typeof window === "undefined";

/** Spring Security's single-page-app setup: read the cookie, send the header. */
function csrfToken() {
  return isServer
    ? undefined
    : document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/)?.[1];
}

/** Every generated endpoint calls this. */
export async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!isServer && accessToken)
    headers.set("Authorization", `Bearer ${accessToken}`);
  const csrf = csrfToken();
  if (csrf && options.method !== "GET")
    headers.set("X-XSRF-TOKEN", decodeURIComponent(csrf));

  // The browser calls its own origin, and next.config.ts forwards /api/v1.
  const origin = isServer ? process.env.API_ORIGIN : "";
  const response = await fetch(`${origin}${url}`, { ...options, headers });
  const text = await response.text();
  const isJson = /\bjson\b/.test(response.headers.get("Content-Type") ?? "");
  const data = text && isJson ? JSON.parse(text) : text || undefined;

  if (!response.ok) throw new ApiProblem(isJson ? data : {}, response);
  return { data, status: response.status, headers: response.headers } as T;
}
