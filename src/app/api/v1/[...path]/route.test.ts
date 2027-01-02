// @vitest-environment node
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { http, passthrough } from "msw";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { GET, POST } from "./route";

/** A real server in the backend's place: what reached it, and its answer. */
let backend: Server;
let seen: { url?: string; headers: IncomingMessage["headers"]; body: string }[];
let answers = true;

beforeEach(async () => {
  seen = [];
  answers = true;
  backend = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      seen.push({ url: request.url, headers: request.headers, body });
      if (answers) response.setHeader("ETag", '"1"').end('{"ok":true}');
    });
  });
  await new Promise<void>((done) => backend.listen(0, "127.0.0.1", done));
  const { port } = backend.address() as AddressInfo;
  vi.stubEnv("API_ORIGIN", `http://127.0.0.1:${port}`);
  server.use(http.all(`http://127.0.0.1:${port}/*`, () => passthrough()));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  backend.closeAllConnections();
  backend.close();
});

const site = "http://demo.localhost:3000";
const host = { host: "demo.localhost:3000" };
const post = (body: BodyInit, headers: Record<string, string> = {}) =>
  new NextRequest(`${site}/api/v1/orders?dry=1`, {
    method: "POST",
    headers: { ...host, ...headers },
    body,
    // Needed for a body that is a stream.
    duplex: "half",
  } as ConstructorParameters<typeof NextRequest>[1]);

it("passes a call on with its address, its body and its answer", async () => {
  const sent = JSON.stringify({ note: "no onions" });
  const answer = await POST(
    post(sent, {
      "content-type": "application/json",
      "content-length": String(sent.length),
      "transfer-encoding": "chunked",
      "x-tenant": "lotus",
    }),
  );
  expect(answer.status).toBe(200);
  expect(answer.headers.get("etag")).toBe('"1"');
  expect(await answer.json()).toEqual({ ok: true });
  expect(seen).toHaveLength(1);
  expect(seen[0]).toMatchObject({ url: "/api/v1/orders?dry=1", body: sent });
  expect(seen[0]?.headers["x-tenant"]).toBe("demo");
});

it("refuses a body that says it is over the limit, and asks nobody", async () => {
  const answer = await POST(
    post("x", { "content-length": String(5 * 1024 * 1024) }),
  );
  expect(answer.status).toBe(413);
  expect(answer.headers.get("content-type")).toBe("application/problem+json");
  expect(await answer.json()).toMatchObject({ code: "REQUEST_TOO_LARGE" });
  expect(seen).toEqual([]);
});

it("stops reading a body that goes over the limit without saying so", async () => {
  let made = 0;
  const endless = new ReadableStream<Uint8Array>({
    pull(controller) {
      made += 1;
      controller.enqueue(new Uint8Array(64 * 1024));
    },
  });
  const answer = await POST(post(endless));
  expect(answer.status).toBe(413);
  // 4 MB is 64 of them, and a few more may be on their way.
  expect(made).toBeLessThan(100);
  expect(seen).toEqual([]);
});

it.each([
  "/api/v1/..%2f..%2factuator",
  "/api/v1/orders%2F..%2f1",
  "/api/v1/..%5cactuator",
  "/api/v1/%2e%2e/%2e%2e/actuator",
])("passes on no address that leads elsewhere: %s", async (path) => {
  const answer = await GET(
    new NextRequest(`${site}${path}`, { headers: host }),
  );
  expect(answer.status).toBe(400);
  expect(seen).toEqual([]);
});

it("says so when the backend does not begin to answer", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  answers = false;
  const waiting = GET(
    new NextRequest(`${site}/api/v1/client-config`, { headers: host }),
  );
  await vi.waitUntil(() => seen.length === 1);
  await vi.advanceTimersByTimeAsync(60_000);
  const answer = await waiting;
  expect(answer.status).toBe(504);
  expect(await answer.json()).toMatchObject({ code: "BACKEND_TIMEOUT" });
});
