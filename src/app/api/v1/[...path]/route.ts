import type { NextRequest } from "next/server";
import { tenantHeaderNames, tenantHeaders } from "@/lib/tenant";

/**
 * The browser calls the API on the restaurant's own domain, and this passes
 * the call to the backend. The refresh cookie then belongs to the restaurant's
 * site, and the backend's address never reaches the browser.
 *
 * `x-forwarded-for` is the guest's address as this server's own front door
 * reports it. The backend counts rate limits by it.
 */
async function forward(request: NextRequest) {
  const headers = new Headers(request.headers);
  for (const name of [...tenantHeaderNames, "host", "connection"])
    headers.delete(name);
  const tenant = tenantHeaders(
    request.headers.get("host"),
    request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol,
  );
  for (const [name, value] of Object.entries(tenant)) headers.set(name, value);

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const { pathname, search } = request.nextUrl;
  const upstream = await fetch(
    new URL(pathname + search, process.env.API_ORIGIN),
    {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      redirect: "manual",
      cache: "no-store",
      signal: request.signal,
    },
  );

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
