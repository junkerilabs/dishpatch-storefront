import { type NextRequest, NextResponse } from "next/server";
import { systemPage } from "@/lib/system-page";
import { tenantHeaders } from "@/lib/tenant";

/**
 * Before any page starts to render, ask the backend whether this address is a
 * restaurant. A page that has begun streaming can no longer answer 404.
 */
export async function proxy(request: NextRequest) {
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
  return NextResponse.next();
}

/** The backend's reason for refusing this address, if it does. */
async function refusal(request: NextRequest): Promise<string | undefined> {
  const forwardedFor = request.headers.get("x-forwarded-for");
  try {
    const response = await fetch(
      new URL("/api/v1/client-config", process.env.API_ORIGIN),
      {
        headers: {
          ...tenantHeaders(
            request.headers.get("host"),
            request.headers.get("x-forwarded-proto") ??
              request.nextUrl.protocol,
          ),
          ...(forwardedFor && { "X-Forwarded-For": forwardedFor }),
        },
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
