import { expect, it } from "vitest";
import { tenantFromHost, tenantHeaders } from "./tenant";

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
  });
  expect(tenantHeaders("order.example.com", "https")).toEqual({
    "X-Forwarded-Host": "order.example.com",
    "X-Forwarded-Proto": "https",
  });
  expect(tenantHeaders(null, "https")).toEqual({});
});
