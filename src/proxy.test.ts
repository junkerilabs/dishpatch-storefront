import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberLook } from "@/lib/system-page";
import { proxy } from "./proxy";

beforeEach(() => {
  vi.stubEnv("API_ORIGIN", "http://backend.test");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the builders' token page", () => {
  const request = () =>
    new NextRequest("http://demo.localhost:3000/theme-tokens/himal");

  it("is not found on a site that has not switched it on", async () => {
    const response = await proxy(request());
    expect(response.status).toBe(404);
    expect(await response.text()).toContain("Page not found");
  });

  it("opens when THEME_TOKENS_PAGE is 1, without asking the backend", async () => {
    vi.stubEnv("THEME_TOKENS_PAGE", "1");
    const backend = vi.spyOn(globalThis, "fetch");
    const response = await proxy(request());
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(backend).not.toHaveBeenCalled();
  });
});

describe("search engines", () => {
  const request = () => new NextRequest("http://demo.localhost:3000/menu");
  const restaurant = () =>
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({}));

  it("are kept out of every page of a site that is not production", async () => {
    restaurant();
    vi.stubEnv("SITE_ENVIRONMENT", "staging");
    const response = await proxy(request());
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("are kept out when the environment is not named at all", async () => {
    restaurant();
    const response = await proxy(request());
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("are let in on production", async () => {
    restaurant();
    vi.stubEnv("SITE_ENVIRONMENT", "production");
    const response = await proxy(request());
    expect(response.headers.get("x-robots-tag")).toBeNull();
  });
});

describe.each([
  ["the page of admin components", "/admin/kit"],
  ["the first ordering page", "/order-proof"],
])("%s", (_page, path) => {
  const request = () => new NextRequest(`http://demo.localhost:3000${path}`);

  it("is not found on a site that has not switched it on", async () => {
    const backend = vi.spyOn(globalThis, "fetch");
    const response = await proxy(request());
    expect(response.status).toBe(404);
    expect(backend).not.toHaveBeenCalled();
  });

  it("opens for a restaurant when THEME_TOKENS_PAGE is 1", async () => {
    vi.stubEnv("THEME_TOKENS_PAGE", "1");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({}));
    const response = await proxy(request());
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});

describe("a backend that fails", () => {
  const request = (path = "/menu?item=7") =>
    new NextRequest(`http://demo.localhost:3000${path}`, {
      headers: { host: "demo.localhost:3000" },
    });
  const look = {
    name: "Namche Kitchen",
    css: ":root{--sf-bg:#FFF8EC}",
    fontsHref: "/theme-fonts/himal.css",
    phone: "+12175550100",
    phoneLabel: "(217) 555-0100",
  };

  it("answers 503 when it does not answer at all, and says when to come back", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("refused"));
    const response = await proxy(request());
    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const html = await response.text();
    expect(html).toContain("Online ordering is not answering right now");
    // This server has not drawn the site: no theme, no name, no number.
    expect(html).not.toContain("Namche Kitchen");
  });

  it("answers 503 for a gateway's error too", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("bad gateway", { status: 502 }),
    );
    expect((await proxy(request())).status).toBe(503);
  });

  it("answers 500 with the backend's request id for an error of its own", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json(
        { code: "INTERNAL_ERROR" },
        { status: 500, headers: { "X-Request-Id": "req-8f3a" } },
      ),
    );
    const response = await proxy(request());
    expect(response.status).toBe(500);
    const html = await response.text();
    expect(html).toContain("Something went wrong");
    expect(html).toContain("<code>req-8f3a</code>");
  });

  it("never puts an id on the page that is not an id", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("", {
        status: 500,
        headers: { "X-Request-Id": "<script>alert(1)</script>" },
      }),
    );
    const html = await (await proxy(request())).text();
    expect(html).not.toContain("alert(1)");
    expect(html).not.toContain("reference");
  });

  it("keeps the restaurant's theme, phone number and a way back to the menu once it has drawn the site", async () => {
    rememberLook("demo.localhost:3000", look);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("refused"));
    const html = await (await proxy(request())).text();
    expect(html).toContain("--sf-bg:#FFF8EC");
    expect(html).toContain('href="/theme-fonts/himal.css"');
    expect(html).toContain("Namche Kitchen");
    expect(html).toContain('href="tel:+12175550100"');
    expect(html).toContain("Call (217) 555-0100");
    expect(html).toContain('href="/menu"');
    // Trying again asks for the same page.
    expect(html).toContain('href="/menu?item=7"');
    expect(html).toContain("or call us to order");
  });

  it("gives the admin the plain page, which has its own look", async () => {
    rememberLook("demo.localhost:3000", look);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("refused"));
    const html = await (await proxy(request("/admin/orders"))).text();
    expect(html).not.toContain("--sf-bg");
    expect(html).not.toContain("Namche Kitchen");
  });

  it("lets a page through on a refusal it does not know", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ code: "RATE_LIMITED" }, { status: 429 }),
    );
    const response = await proxy(request());
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});

describe("an address that is not a working restaurant", () => {
  const refused = (status: number, code: string) =>
    vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json({ code }, { status }));
  const request = () => new NextRequest("http://x.localhost:3000/menu");

  it("gets a plain page with no theme and no hint why", async () => {
    rememberLook("x.localhost:3000", {
      name: "Was Here Once",
      css: ":root{--sf-bg:#000}",
      fontsHref: "/theme-fonts/himal.css",
    });
    for (const [status, code] of [
      [404, "TENANT_NOT_FOUND"],
      [403, "TENANT_SUSPENDED"],
    ] as const) {
      refused(status, code);
      const response = await proxy(request());
      expect(response.status).toBe(status);
      const html = await response.text();
      expect(html).not.toContain("--sf-");
      expect(html).not.toContain("Was Here Once");
      expect(html).not.toMatch(/suspend|unpaid|payment|plan|account/i);
    }
  });
});

describe("where a chat app sends people to approve it", () => {
  const query = "?client_id=abc&state=a%2Fb&x=1&x=2";
  const at = (host: string, path = "/connect") =>
    new NextRequest(`http://${host}${path}${query}`, { headers: { host } });

  it("answers on the address all restaurants share, without a restaurant", async () => {
    vi.stubEnv("PAYMENTS_RETURN_ORIGIN", "https://pay.example");
    const backend = vi.spyOn(globalThis, "fetch");
    const response = await proxy(at("pay.example"));
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(backend).not.toHaveBeenCalled();
  });

  it("goes to the admin on a restaurant's own address, the request untouched", async () => {
    vi.stubEnv("PAYMENTS_RETURN_ORIGIN", "https://pay.example");
    const response = await proxy(at("demo.localhost:3000"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      `http://demo.localhost:3000/admin/connect${query}`,
    );
  });

  it("opens nothing else on the shared address", async () => {
    vi.stubEnv("PAYMENTS_RETURN_ORIGIN", "https://pay.example");
    const backend = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        Response.json({ code: "TENANT_NOT_FOUND" }, { status: 404 }),
      );
    const response = await proxy(at("pay.example", "/connect/more"));
    expect(backend).toHaveBeenCalled();
    expect(response.headers.get("x-middleware-next")).toBeNull();
  });
});
