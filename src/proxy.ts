import { type NextRequest, NextResponse } from "next/server";
import {
  errorPage,
  notAnsweringPage,
  recalledLook,
  systemPage,
} from "@/lib/system-page";
import { backendHeaders } from "@/lib/tenant";

/**
 * Before any page starts to render, ask the backend whether this address is a
 * restaurant. A page that has begun streaming can no longer answer 404.
 */
export async function proxy(request: NextRequest) {
  // The builders' reference page belongs to no restaurant. Off unless asked for.
  if (request.nextUrl.pathname.startsWith("/theme-tokens"))
    return process.env.THEME_TOKENS_PAGE === "1"
      ? unlisted(NextResponse.next())
      : systemPage(404, "Page not found", "There is nothing at this address.");

  // So are the page that shows the admin's components and the first ordering
  // page, which nothing links to.
  if (
    /^\/(admin\/kit|order-proof)\/?$/.test(request.nextUrl.pathname) &&
    process.env.THEME_TOKENS_PAGE !== "1"
  )
    return systemPage(
      404,
      "Page not found",
      "There is nothing at this address.",
    );

  // The one address Stripe and the chat apps send every owner to is no
  // restaurant's: its pages send each owner on to their own site.
  if (isSharedAddress(request)) return unlisted(NextResponse.next());
  // On a restaurant's own address nobody has to say which restaurant.
  // Next.js leaves the host out of the answer, so it is the browser's own.
  if (request.nextUrl.pathname === "/connect")
    return NextResponse.redirect(
      new URL(`/admin/connect${request.nextUrl.search}`, request.url),
    );

  const answer = await ask(request);
  if (answer.code === "TENANT_SUSPENDED")
    return systemPage(
      403,
      "Online ordering is paused for this restaurant",
      "This site is not taking orders right now. Please contact the restaurant directly.",
    );
  if (answer.code === "TENANT_NOT_FOUND" || answer.code === "TENANT_REQUIRED")
    return systemPage(
      404,
      "There is no restaurant at this address",
      "Check the address for a typing mistake, or ask the restaurant for its ordering link.",
    );
  if (answer.failed) {
    // The restaurant's theme and phone number, if this server has drawn its
    // site before. The admin has its own look and gets the plain page.
    const admin = /^\/admin(\/|$)/.test(request.nextUrl.pathname);
    const look = admin ? undefined : recalledLook(request.headers.get("host"));
    const again = `${request.nextUrl.pathname}${request.nextUrl.search}`;
    return answer.failed === "silent"
      ? notAnsweringPage(look, again)
      : errorPage(look, answer.requestId, again);
  }
  return unlisted(NextResponse.next());
}

/** A Stripe return page or the chat apps' page on the shared address, when one is set. */
function isSharedAddress(request: NextRequest) {
  const shared = process.env.PAYMENTS_RETURN_ORIGIN;
  if (
    !shared ||
    !/^\/(settings\/payments(\/|$)|connect$)/.test(request.nextUrl.pathname)
  )
    return false;
  try {
    return request.headers.get("host") === new URL(shared).host;
  } catch {
    return false;
  }
}

/**
 * Only a production site may be found by search engines. Staging, a preview
 * or a developer's machine tells them to stay out, on every page.
 */
function unlisted(response: NextResponse) {
  if (process.env.SITE_ENVIRONMENT !== "production")
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

type Answer = {
  /** The backend's reason for refusing this address, if it does. */
  code?: string;
  /** "silent": no answer, or a gateway's. "broken": an error of its own. */
  failed?: "silent" | "broken";
  requestId?: string;
};

/** How long a page waits for the backend before saying it is not answering. */
const patienceMs = 10_000;

/** Asks the backend whether this address is a restaurant it can serve. */
async function ask(request: NextRequest): Promise<Answer> {
  let response: Response;
  try {
    response = await fetch(
      new URL("/api/v1/client-config", process.env.API_ORIGIN),
      {
        headers: backendHeaders(request.headers, request.nextUrl.protocol),
        cache: "no-store",
        signal: AbortSignal.timeout(patienceMs),
      },
    );
  } catch {
    return { failed: "silent" };
  }
  if (response.ok) return {};
  if ([502, 503, 504].includes(response.status)) return { failed: "silent" };
  if (response.status >= 500)
    return {
      failed: "broken",
      requestId: requestIdOf(response.headers.get("X-Request-Id")),
    };
  try {
    return { code: (await response.json()).code };
  } catch {
    // A refusal this site does not know. The page itself will say more.
    return {};
  }
}

/** The backend's id for a request, if it looks like one: it goes on a page. */
const requestIdOf = (sent: string | null) =>
  sent && /^[\w.:-]{1,100}$/.test(sent) ? sent : undefined;

export const config = {
  matcher: "/((?!api/|_next/static|_next/image|favicon.ico).*)",
};
