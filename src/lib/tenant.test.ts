import { afterEach, expect, it, vi } from "vitest";
import {
  backendHeaders,
  clientAddress,
  tenantFromHost,
  tenantHeaders,
} from "./tenant";

afterEach(() => vi.unstubAllEnvs());

it("reads the restaurant from a .localhost address only", () => {
  expect(tenantFromHost("demo.localhost:3000")).toBe("demo");
  expect(tenantFromHost("my-cafe.localhost")).toBe("my-cafe");
  expect(tenantFromHost("localhost:3000")).toBeUndefined();
  expect(tenantFromHost("demo.localhost.evil.example")).toBeUndefined();
  expect(tenantFromHost("a.b.localhost")).toBeUndefined();
  expect(tenantFromHost(null)).toBeUndefined();
});

it("names a local restaurant by its slug and any other by its domain", () => {
  expect(tenantHeaders("demo.localhost:3000", "http:")).toEqual({
    "X-Tenant": "demo",
    "X-Forwarded-Host": "demo.localhost:3000",
    "X-Forwarded-Proto": "http",
    "X-Forwarded-Port": "3000",
  });
  expect(tenantHeaders("order.example.com", "https")).toEqual({
    "X-Forwarded-Host": "order.example.com",
    "X-Forwarded-Proto": "https",
    "X-Forwarded-Port": "443",
  });
  expect(tenantHeaders(null, "https")).toEqual({});
});

it.each(["production", "preview"])(
  "takes no restaurant's name from a .localhost address on a %s server",
  (environment) => {
    vi.stubEnv("SITE_ENVIRONMENT", environment);
    expect(tenantHeaders("demo.localhost:3000", "http:")).toEqual({
      "X-Forwarded-Host": "demo.localhost:3000",
      "X-Forwarded-Proto": "http",
      "X-Forwarded-Port": "3000",
    });
  },
);

it("believes only the address a front door of ours added", () => {
  const header = "1.2.3.4, 203.0.113.9, 10.0.0.2";
  // Nothing in front: the whole header is the caller's own words.
  expect(clientAddress(header)).toBeUndefined();
  vi.stubEnv("TRUSTED_PROXY_HOPS", "0");
  expect(clientAddress(header)).toBeUndefined();
  vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
  expect(clientAddress(header)).toBe("10.0.0.2");
  vi.stubEnv("TRUSTED_PROXY_HOPS", "2");
  expect(clientAddress(header)).toBe("203.0.113.9");
  expect(clientAddress("10.0.0.2")).toBeUndefined();
  expect(clientAddress(null)).toBeUndefined();
  vi.stubEnv("TRUSTED_PROXY_HOPS", "many");
  expect(clientAddress(header)).toBeUndefined();
});

it("believes what the visitor's scheme was only from a front door of ours", () => {
  const sent = new Headers({
    host: "order.example.com",
    "x-forwarded-proto": "https",
  });
  const scheme = () => backendHeaders(sent, "http:")["X-Forwarded-Proto"];
  vi.stubEnv("TRUSTED_PROXY_HOPS", "0");
  expect(scheme()).toBe("http");
  vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
  expect(scheme()).toBe("https");
});
