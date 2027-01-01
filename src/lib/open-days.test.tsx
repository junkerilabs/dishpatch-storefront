import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiProblem } from "@/api/http";
import { useOpenDays } from "./open-days";

const evening = (day: string) => `${day}T23:00:00Z`;
/** Each test starts an hour after the one before: the asks are counted by the minute. */
let hour = 0;
beforeEach(() => {
  hour += 1;
  vi.useFakeTimers({
    now: Date.UTC(2026, 2, 14, hour),
    shouldAdvanceTime: true,
  });
});
afterEach(() => vi.useRealTimers());

const show = (
  read: (day: string, party: number) => Promise<string[]>,
  rest: Partial<Parameters<typeof useOpenDays>[0]> = {},
) =>
  renderHook(
    (props: { party: number }) =>
      useOpenDays({
        first: "2026-03-14",
        last: "2026-04-13",
        read,
        ...rest,
        ...props,
      }),
    { initialProps: { party: 2 } },
  );

it("asks for the shown day first, then the rest of its month, and no other month until it shows", async () => {
  const asked: string[] = [];
  const { result } = show(async (day) => {
    asked.push(day);
    return [evening(day)];
  });
  await waitFor(() => expect(asked).toHaveLength(18));
  expect(asked[0]).toBe("2026-03-14");
  expect(asked.every((day) => day.startsWith("2026-03"))).toBe(true);
  expect(new Set(asked).size).toBe(18);
  act(() => result.current.showMonth("2026-04"));
  await waitFor(() => expect(asked).toHaveLength(31));
  // Looking at another month keeps the day.
  expect(result.current.day).toBe("2026-03-14");
});

it("opens on the first day with a time, and keeps a day the guest tapped", async () => {
  const { result } = show(async (day) =>
    day < "2026-03-16" || day === "2026-03-20" ? [] : [evening(day)],
  );
  await waitFor(() =>
    expect(result.current.times).toEqual({
      state: "read",
      times: [evening("2026-03-16")],
    }),
  );
  expect(result.current.day).toBe("2026-03-16");
  expect(result.current.isClosed("2026-03-14")).toBe(true);
  await waitFor(() => expect(result.current.isClosed("2026-03-20")).toBe(true));
  act(() => result.current.pickDay("2026-03-20"));
  expect(result.current.day).toBe("2026-03-20");
  expect(result.current.times).toEqual({ state: "read", times: [] });
});

it("knows that a day without room for two has none for four, and asks again for two after four", async () => {
  const asked: string[] = [];
  const { result, rerender } = show(
    async (day, party) => {
      asked.push(`${day} ${party}`);
      if (day === "2026-03-16") return [];
      return day === "2026-03-17" && party > 2 ? [] : [evening(day)];
    },
    { last: "2026-03-18" },
  );
  await waitFor(() => expect(asked).toHaveLength(5));
  rerender({ party: 4 });
  expect(result.current.isClosed("2026-03-16")).toBe(true);
  await waitFor(() => expect(result.current.isClosed("2026-03-17")).toBe(true));
  expect(asked).not.toContain("2026-03-16 4");
  // What two were told still holds for two.
  rerender({ party: 2 });
  expect(result.current.isClosed("2026-03-17")).toBe(false);
  expect(asked).toHaveLength(9);
});

it("leaves room under the backend's limit for the day a guest taps", async () => {
  const asked: string[] = [];
  const { result, rerender } = show(async (day, party) => {
    asked.push(`${day} ${party}`);
    return [evening(day)];
  });
  for (const party of [2, 3, 4, 5]) {
    rerender({ party });
    await act(() => vi.advanceTimersByTimeAsync(2_000));
  }
  // 40 ahead of the guest, and the shown day for each party after that.
  expect(asked.length).toBeLessThanOrEqual(44);
  act(() => result.current.pickDay("2026-03-30"));
  await waitFor(() => expect(asked).toContain("2026-03-30 5"));
  // A minute on, the rest of the month is asked for.
  await act(() => vi.advanceTimersByTimeAsync(61_000));
  await waitFor(() => expect(asked).toContain("2026-03-31 5"));
});

it("waits and asks once more when the backend is busy, and says when a day cannot be read", async () => {
  const busy = new ApiProblem(
    { code: "RATE_LIMITED" },
    new Response(null, { status: 429, headers: { "Retry-After": "1" } }),
  );
  let refusals = 1;
  const read = vi.fn(async (day: string) => {
    if (refusals-- > 0) throw busy;
    return [evening(day)];
  });
  const { result } = show(read, { last: "2026-03-14" });
  expect(result.current.times.state).toBe("asking");
  await waitFor(() => expect(result.current.times.state).toBe("read"), {
    timeout: 3000,
  });

  refusals = 99;
  act(() => result.current.askAgain());
  await waitFor(() => expect(result.current.times.state).toBe("failed"), {
    timeout: 4000,
  });
  refusals = 0;
  act(() => result.current.askAgain());
  await waitFor(() => expect(result.current.times.state).toBe("read"));
});
