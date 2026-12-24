import { type NextRequest, NextResponse } from "next/server";
import { tenantFromHost } from "@/lib/tenant";

/** Browser calls to /api/v1 go to the backend, named with the site's tenant. */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  const tenant = tenantFromHost(request.headers.get("host"));
  if (tenant) headers.set("X-Tenant", tenant);
  else headers.delete("X-Tenant");
  const { pathname, search } = request.nextUrl;
  return NextResponse.rewrite(
    new URL(pathname + search, process.env.API_ORIGIN),
    { request: { headers } },
  );
}

export const config = { matcher: "/api/v1/:path*" };
