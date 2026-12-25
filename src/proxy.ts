import { type NextRequest, NextResponse } from "next/server";
import { systemPage } from "@/lib/system-page";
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

  // So is the page that shows the admin's components.
  if (
    request.nextUrl.pathname === "/admin/kit" &&
    process.env.THEME_TOKENS_PAGE !== "1"
  )
    return systemPage(
      404,
      "Page not found",
      "There is nothing at this address.",
    );

  const code = await refusal(request);
  if (code === "TENANT_SUSPENDED")
    return systemPage(
      403,
      "Online ordering is paused for this restaurant",
      "This site is not taking orders right now. Please contact the restaurant directly.",
    );
  if (code === "TENANT_NOT_FOUND" || code === "TENANT_REQUIRED")
    return systemPage(
      404,
      "There is no restaurant at this address",
      "Check the address for a typing mistake, or ask the restaurant for its ordering link.",
    );
  return unlisted(NextResponse.next());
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

/** The backend's reason for refusing this address, if it does. */
async function refusal(request: NextRequest): Promise<string | undefined> {
  try {
    const response = await fetch(
      new URL("/api/v1/client-config", process.env.API_ORIGIN),
      {
        headers: backendHeaders(request.headers, request.nextUrl.protocol),
        cache: "no-store",
      },
    );
    return response.ok ? undefined : (await response.json()).code;
  } catch {
    // The backend is down or answered something else. The page says so.
    return undefined;
  }
}

export const config = {
  matcher: "/((?!api/|_next/static|_next/image|favicon.ico).*)",
};
