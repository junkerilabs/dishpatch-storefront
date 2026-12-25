import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { proxy } from "./proxy";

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

describe("the page of admin components", () => {
  const request = () => new NextRequest("http://demo.localhost:3000/admin/kit");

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
