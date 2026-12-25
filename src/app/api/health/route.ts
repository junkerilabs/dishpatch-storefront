/**
 * Says this server is up. The container's health check asks it. It does not
 * ask the backend, so a backend that is down does not restart the storefront.
 */
export function GET() {
  return new Response("ok", {
    headers: { "Cache-Control": "no-store", "Content-Type": "text/plain" },
  });
}
