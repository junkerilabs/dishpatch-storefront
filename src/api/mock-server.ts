import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";

// The first change of a visit fetches the CSRF cookie. Every test has that.
export const server = setupServer(
  http.get("*/api/v1/auth/csrf", () => new HttpResponse(null, { status: 204 })),
);
