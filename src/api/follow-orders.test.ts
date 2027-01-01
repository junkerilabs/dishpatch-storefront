import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followOrders, silentForMs } from "./follow-orders";
import { setAccessToken, setSessionHooks } from "./http";

type Stream = {
  headers: Headers;
  send: (name: string, id: string, data?: object) => void;
  end: () => void;
};
/** Every stream asked for, oldest first. */
let streams: Stream[] = [];
/** The status of each answer to come. Without one the stream opens. */
let refusals: number[] = [];
let leaving: AbortController;
const told = { onNews: vi.fn(), onLive: vi.fn() };

beforeEach(() => {
  streams = [];
  refusals = [];
  leaving = new AbortController();
  told.onNews.mockReset();
  told.onLive.mockReset();
  setAccessToken("token-1");
  // In place of the browser's own: a stream that is let go while it is open
  // is what these tests are about, and the mock server takes that for a fault.
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    expect(url).toBe("/api/v1/locations/loc-1/order-events");
    init.signal?.throwIfAborted();
    const encoder = new TextEncoder();
    let to: ReadableStreamDefaultController<Uint8Array> | undefined;
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        to = controller;
      },
    });
    streams.push({
      headers: new Headers(init.headers),
      send: (name, id, data = {}) =>
        to?.enqueue(
          encoder.encode(
            `event:${name}\nid:${id}\ndata:${JSON.stringify(data)}\n\n`,
          ),
        ),
      end: () => to?.close(),
    });
    const status = refusals.shift();
    return status
      ? Response.json({ status }, { status })
      : new Response(body, {
          headers: { "Content-Type": "text/event-stream" },
        });
  });
});
afterEach(() => {
  leaving.abort();
  setSessionHooks(undefined);
  setAccessToken(undefined);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const follow = () => followOrders("loc-1", told, leaving.signal);
const opened = (count: number) =>
  vi.waitFor(() => expect(streams).toHaveLength(count), 3_000);
const news = (count: number) =>
  vi.waitFor(() => expect(told.onNews).toHaveBeenCalledTimes(count), 3_000);

describe("following a location's orders", () => {
  it("asks with the person's token, and says so once it is open", async () => {
    void follow();
    // Reading once on opening covers a change nobody was told of.
    await news(1);
    expect(told.onLive.mock.calls).toEqual([[true]]);
    expect(streams[0]?.headers.get("Authorization")).toBe("Bearer token-1");
    expect(streams[0]?.headers.get("Accept")).toBe("text/event-stream");
    expect(streams[0]?.headers.has("Last-Event-ID")).toBe(false);
  });

  it("tells of a change, and not of a heartbeat", async () => {
    void follow();
    await news(1);
    streams[0]?.send("ready", "t1");
    streams[0]?.send("heartbeat", "t2");
    streams[0]?.send("order-changed", "t3", { orderId: "o-1" });
    await news(2);
  });

  it("connects again when the stream ends, naming the last event it got", async () => {
    void follow();
    await news(1);
    streams[0]?.send("order-changed", "t7", { orderId: "o-1" });
    await news(2);
    streams[0]?.end();
    await opened(2);
    expect(streams[1]?.headers.get("Last-Event-ID")).toBe("t7");
    await news(3);
    // An end that was to be expected is not a lost connection.
    expect(told.onLive).not.toHaveBeenCalledWith(false);
  });

  it("renews a token that ran out, and follows with the new one", async () => {
    refusals = [401];
    const renew = vi.fn(async () => {
      setAccessToken("token-2");
      return true;
    });
    setSessionHooks({ renew, end: vi.fn(), epoch: () => 1 });
    void follow();
    await news(1);
    expect(renew).toHaveBeenCalledOnce();
    expect(streams[1]?.headers.get("Authorization")).toBe("Bearer token-2");
  });

  it("says it is not live while it is refused, and tries again", async () => {
    refusals = [503, 429];
    void follow();
    await news(1);
    expect(streams).toHaveLength(3);
    expect(told.onLive.mock.calls).toEqual([[false], [false], [true]]);
  });

  it("stops where the location is not this person's", async () => {
    refusals = [404];
    await follow();
    expect(streams).toHaveLength(1);
    expect(told.onLive.mock.calls).toEqual([[false]]);
    expect(told.onNews).not.toHaveBeenCalled();
  });

  it("gives up on a connection that went silent, and opens another", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    void follow();
    await news(1);
    await vi.advanceTimersByTimeAsync(silentForMs - 5_000);
    streams[0]?.send("heartbeat", "t1");
    await vi.advanceTimersByTimeAsync(silentForMs - 5_000);
    expect(streams).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10_000);
    await opened(2);
    await news(2);
    expect(told.onLive.mock.calls).toEqual([[true], [false], [true]]);
  });

  it("lets the stream go when the person leaves, and says nothing more", async () => {
    const done = follow();
    await news(1);
    leaving.abort();
    await done;
    expect(told.onLive.mock.calls).toEqual([[true]]);
    expect(streams).toHaveLength(1);
  });
});
