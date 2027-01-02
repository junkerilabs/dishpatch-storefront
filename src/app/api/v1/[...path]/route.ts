import type { NextRequest } from "next/server";
import { backendHeaders, forwardingHeaderNames } from "@/lib/tenant";

/**
 * The largest body passed on, above the longest that any API call takes (a
 * whole kitchen or table plan, under 3 MB). Photos go straight to the picture
 * storage and never come through here.
 */
const maxBodyBytes = 4 * 1024 * 1024;

/**
 * How long the backend has to begin its answer. A stream of events begins at
 * once and may then stay open for as long as it likes.
 */
const patienceMs = 60_000;

/** About this connection alone, so not for the next one (RFC 9110, 7.6.1). */
const connectionHeaderNames = [
  "connection",
  "expect",
  "keep-alive",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
];

/** An answer of this server's own, in the shape of the backend's. */
const refuse = (status: number, code: string, title: string) =>
  Response.json(
    { status, code, title },
    {
      status,
      headers: {
        "Content-Type": "application/problem+json",
        "Cache-Control": "no-store",
      },
    },
  );
const tooLarge = () =>
  refuse(413, "REQUEST_TOO_LARGE", "This is too large to send.");

/**
 * The browser calls the API on the restaurant's own domain, and this passes
 * the call to the backend. The refresh cookie then belongs to the restaurant's
 * site, and the backend's address never reaches the browser.
 *
 * Whatever the caller says about its own address, host or restaurant is
 * dropped, and this server's own answer is sent instead. A body is passed on
 * as it arrives, never held here whole, and only up to a limit.
 */
async function forward(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // An address is made of whole steps. The backend refuses an encoded slash
  // too, and nothing here sends one.
  const target = new URL(pathname + search, process.env.API_ORIGIN);
  if (!target.pathname.startsWith("/api/v1/") || /%2f|%5c/i.test(pathname))
    return refuse(400, "BAD_REQUEST", "This address is not valid.");
  if (Number(request.headers.get("content-length") ?? 0) > maxBodyBytes)
    return tooLarge();

  const headers = new Headers(request.headers);
  for (const name of [
    ...forwardingHeaderNames,
    ...connectionHeaderNames,
    "host",
  ])
    headers.delete(name);
  const ours = backendHeaders(request.headers, request.nextUrl.protocol);
  for (const [name, value] of Object.entries(ours)) headers.set(name, value);

  let over = false;
  let taken = 0;
  const limit = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      taken += chunk.byteLength;
      over = taken > maxBodyBytes;
      if (over) controller.error(new Error("The body is over the limit."));
      else controller.enqueue(chunk);
    },
  });
  const late = new AbortController();
  const timer = setTimeout(() => late.abort(), patienceMs);
  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body: request.body?.pipeThrough(limit),
      // Needed for a body that is sent while it is still arriving.
      duplex: "half",
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.any([request.signal, late.signal]),
    } as RequestInit);
  } catch (error) {
    if (over) return tooLarge();
    if (late.signal.aborted)
      return refuse(504, "BACKEND_TIMEOUT", "The server took too long.");
    throw error;
  } finally {
    clearTimeout(timer);
  }

  const responseHeaders = new Headers(upstream.headers);
  // fetch has already decoded the body, so these no longer describe it.
  for (const name of ["content-encoding", "content-length", "connection"])
    responseHeaders.delete(name);
  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export {
  forward as DELETE,
  forward as GET,
  forward as HEAD,
  forward as PATCH,
  forward as POST,
  forward as PUT,
};
