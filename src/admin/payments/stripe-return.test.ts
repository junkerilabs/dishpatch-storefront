// @vitest-environment node
import { HttpResponse, http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import {
  decodeNoted,
  encodeNoted,
  isPassThroughHost,
  leaveForStripe,
  sendBack,
  siteOf,
  stripeAddress,
} from "./stripe-return";

const location = "00000000-0000-4000-8000-000000000009";
const stripe = "https://accounts.stripe.com/r/acct_1#alu_test_1";
let known: string[];
let asked: (string | null)[];
beforeEach(() => {
  vi.stubEnv("API_ORIGIN", "http://backend.test");
  vi.stubEnv("PAYMENTS_RETURN_ORIGIN", "https://app.example.com");
  known = ["momo.example"];
  asked = [];
  server.use(
    http.get("http://backend.test/api/v1/client-config", ({ request }) => {
      const host = request.headers.get("x-forwarded-host");
      asked.push(host);
      return known.includes(host ?? "")
        ? HttpResponse.json({ name: "Momo House" })
        : HttpResponse.json({ code: "TENANT_NOT_FOUND" }, { status: 404 });
    }),
  );
});
afterEach(() => vi.unstubAllEnvs());

const leave = (
  fields: Record<string, string>,
  headers: Record<string, string> = {},
) =>
  leaveForStripe(
    new Request("https://app.example.com/settings/payments/leave", {
      method: "POST",
      headers: {
        host: "app.example.com",
        origin: "https://momo.example",
        "content-type": "application/x-www-form-urlencoded",
        ...headers,
      },
      body: new URLSearchParams(fields),
    }),
  );
const comeBack = (path: string, cookie?: string, host = "app.example.com") =>
  sendBack(
    new Request(`https://${host}${path}`, {
      headers: { host, ...(cookie ? { cookie } : {}) },
    }),
    path.includes("connected")
      ? "connected"
      : path.includes("refresh")
        ? "refresh"
        : "return",
  );
const cookieOf = (response: Response) =>
  (response.headers.get("set-cookie") ?? "").split(";")[0];

describe("what may be trusted", () => {
  it("takes only Stripe's own pages for this as a place to go", () => {
    for (const good of [
      stripe,
      "https://connect.stripe.com/setup/s/abc",
      "https://connect.stripe.com/oauth/authorize?state=st_9",
    ])
      expect(stripeAddress(good)).toBe(good);
    for (const bad of [
      "http://accounts.stripe.com/r/acct_1",
      "https://accounts.stripe.com.example.com/r/acct_1",
      "https://my.accounts.stripe.com/r/acct_1",
      "https://my-accounts.stripe.com/r/acct_1",
      "https://stripe.com/r/acct_1",
      "https://dashboard.stripe.com/r/acct_1",
      "https://evil.example/?accounts.stripe.com",
      "https://evil.example/#accounts.stripe.com",
      "https://user@accounts.stripe.com/r/acct_1",
      "https://user:word@accounts.stripe.com/r/acct_1",
      "https://accounts.stripe.com@evil.example/r/acct_1",
      "http://connect.stripe.com/setup",
      "https://connect.stripe.com.evil.example/setup",
      "https://evil.example/?connect.stripe.com",
      "https://user@connect.stripe.com/setup",
      "javascript:alert(1)",
      "",
      undefined,
    ])
      expect(stripeAddress(bad)).toBeUndefined();
  });

  it("reads a site from the browser's Origin, and nothing odd", () => {
    expect(siteOf("https://Momo.example")).toEqual({
      scheme: "https",
      host: "momo.example",
    });
    expect(siteOf("http://demo.localhost:3100")?.host).toBe(
      "demo.localhost:3100",
    );
    for (const bad of [
      null,
      "null",
      "https://momo.example/path",
      "https://user@momo.example",
      "ftp://momo.example",
      // Plain http is for a machine's own address only.
      "http://momo.example",
      "http://localhost.evil.example",
    ])
      expect(siteOf(bad)).toBeUndefined();
  });

  it("keeps the note whole, and drops one that was tampered with", () => {
    const noted = {
      host: "momo.example",
      scheme: "https" as const,
      locationId: location,
    };
    expect(decodeNoted(encodeNoted(noted))).toEqual(noted);
    expect(decodeNoted("not-a-note")).toBeUndefined();
    expect(
      decodeNoted(encodeNoted({ ...noted, scheme: "http" })),
    ).toBeUndefined();
    expect(decodeNoted(encodeNoted({ ...noted, state: "st_1" }))?.state).toBe(
      "st_1",
    );
    expect(
      decodeNoted(encodeNoted({ ...noted, host: "evil.example/x?" })),
    ).toBeUndefined();
    expect(
      decodeNoted(encodeNoted({ ...noted, locationId: "../admin" })),
    ).toBeUndefined();
    expect(decodeNoted(undefined)).toBeUndefined();
  });

  it("does the pass-through only on the shared address, when one is set", () => {
    expect(isPassThroughHost("app.example.com")).toBe(true);
    expect(isPassThroughHost("momo.example")).toBe(false);
    vi.stubEnv("PAYMENTS_RETURN_ORIGIN", "");
    expect(isPassThroughHost("momo.example")).toBe(true);
  });
});

describe("leaving for Stripe", () => {
  it("notes the site the browser came from and goes on to Stripe", async () => {
    const response = await leave({ to: stripe, location });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(
      `<meta http-equiv="refresh" content="0;url=${stripe}">`,
    );
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/^__Host-pay_return=[^;]+; Path=\/;/);
    expect(decodeNoted(cookieOf(response).split("=")[1])).toEqual({
      host: "momo.example",
      scheme: "https",
      locationId: location,
    });
    expect(asked).toEqual(["momo.example"]);
  });

  it("notes the one-time word of a link to connect an account", async () => {
    const response = await leave({
      to: "https://connect.stripe.com/oauth/authorize?state=st_9",
      location,
    });
    expect(decodeNoted(cookieOf(response).split("=")[1])?.state).toBe("st_9");
  });

  it("goes nowhere but Stripe", async () => {
    const response = await leave({ to: "https://evil.example/", location });
    expect(response.status).toBe(400);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("refuses a site the backend does not know as a restaurant's", async () => {
    const response = await leave(
      { to: stripe, location },
      { origin: "https://evil.example" },
    );
    expect(response.status).toBe(400);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(asked).toEqual(["evil.example"]);
  });

  it("takes no site from the form, only from the browser", async () => {
    const response = await leave(
      { to: stripe, location, site: "https://momo.example" },
      { origin: "null" },
    );
    expect(response.status).toBe(400);
    expect(asked).toEqual([]);
  });

  it("needs a real location", async () => {
    expect((await leave({ to: stripe, location: "x" })).status).toBe(400);
  });

  it("is not there on a restaurant's own address when a shared one is set", async () => {
    const response = await leave(
      { to: stripe, location },
      { host: "momo.example" },
    );
    expect(response.status).toBe(404);
  });

  it("escapes what goes into the page", async () => {
    const odd = `${stripe}?a="><script>alert(1)</script>`;
    const text = await (await leave({ to: odd, location })).text();
    expect(text).not.toContain("<script>");
  });
});

describe("coming back from Stripe", () => {
  const noted = (host = "momo.example", state?: string) =>
    `__Host-pay_return=${encodeNoted({ host, scheme: "https", locationId: location, ...(state ? { state } : {}) })}`;

  it.each([
    ["/settings/payments", "return"],
    ["/settings/payments/refresh", "refresh"],
  ])("%s sends the owner on to their own admin", async (path, back) => {
    const response = await comeBack(path, noted());
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      `https://momo.example/admin/payments/stripe?location=${location}&back=${back}`,
    );
    // The note is used once.
    expect(response.headers.get("set-cookie")).toMatch(/Max-Age=0/);
    expect(asked).toEqual(["momo.example"]);
  });

  it("takes no note that a neighbouring address could have left", async () => {
    const response = await comeBack(
      "/settings/payments",
      noted().replace("__Host-", ""),
    );
    expect(response.status).toBe(200);
    expect(asked).toEqual([]);
  });

  it("passes Stripe's answer on, and nothing else from the address", async () => {
    const response = await comeBack(
      "/settings/payments/connected?code=ac_1&state=st_1&to=https://evil.example&location=other",
      noted("momo.example", "st_1"),
    );
    const to = new URL(response.headers.get("location") ?? "");
    expect(to.origin).toBe("https://momo.example");
    expect(Object.fromEntries(to.searchParams)).toEqual({
      location,
      back: "connected",
      code: "ac_1",
      state: "st_1",
    });
  });

  it("passes a refusal on", async () => {
    const response = await comeBack(
      "/settings/payments/connected?error=access_denied&state=st_1",
      noted("momo.example", "st_1"),
    );
    expect(response.headers.get("location")).toContain("error=access_denied");
  });

  it.each([
    ["another link's", noted("momo.example", "st_2")],
    ["a set-up link's, which has none", noted()],
  ])("keeps Stripe's code from a site whose note is %s", async (_, cookie) => {
    const response = await comeBack(
      "/settings/payments/connected?code=ac_1&state=st_1",
      cookie,
    );
    const to = new URL(response.headers.get("location") ?? "");
    expect(Object.fromEntries(to.searchParams)).toEqual({
      location,
      back: "connected",
      error: "not_this_link",
    });
  });

  it("sends nobody anywhere without a note", async () => {
    const response = await comeBack(
      "/settings/payments?to=https://evil.example",
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(await response.text()).toContain(
      "Go back to your restaurant’s admin",
    );
  });

  it("does not send an owner to a site the backend no longer knows", async () => {
    const response = await comeBack(
      "/settings/payments",
      noted("gone.example"),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("is not there on a restaurant's own address when a shared one is set", async () => {
    const response = await comeBack(
      "/settings/payments",
      noted(),
      "momo.example",
    );
    expect(response.status).toBe(404);
  });
});
