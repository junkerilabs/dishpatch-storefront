import { expect, test } from "vitest";
import { ApiProblem } from "@/api/http";
import {
  bookingDone,
  bookingKeyFor,
  dayLabel,
  daysBetween,
  reserveProblem,
  timeLabel,
  todayIn,
  whenLabel,
} from "./reserve-rules";

const refused = (status: number, code: string, headers = {}) =>
  new ApiProblem({ code, status }, new Response(null, { status, headers }));

test("the days offered run from the first to the last, across a month's end", () => {
  expect(daysBetween("2026-02-27", "2026-03-02")).toEqual([
    "2026-02-27",
    "2026-02-28",
    "2026-03-01",
    "2026-03-02",
  ]);
  expect(daysBetween("2026-03-02", "2026-03-01")).toEqual([]);
  expect(daysBetween(undefined, "2026-03-01")).toEqual([]);
});

test("today is the restaurant's day, not the guest's", () => {
  // Late evening in Chicago is already tomorrow in UTC.
  const now = new Date("2026-03-15T03:30:00Z");
  expect(todayIn("America/Chicago", now)).toBe("2026-03-14");
  expect(todayIn("Asia/Kathmandu", now)).toBe("2026-03-15");
});

test("days and times read in words, in the restaurant's time zone", () => {
  expect(dayLabel("2026-03-14", "2026-03-14")).toBe("Today");
  expect(dayLabel("2026-03-15", "2026-03-14")).toBe("Tomorrow");
  expect(dayLabel("2026-03-18", "2026-03-14")).toBe("Wednesday");
  expect(dayLabel("2026-03-25", "2026-03-14")).toBe("Wed, Mar 25");
  expect(timeLabel("2026-03-21T00:00:00Z", "America/Chicago")).toBe("7:00 pm");
  expect(whenLabel("2026-03-21T00:00:00Z", "America/Chicago")).toBe(
    "Friday, March 20 at 7:00 pm",
  );
  // The night the clocks go forward there: 1:30 am is still winter time.
  expect(timeLabel("2026-03-08T07:30:00Z", "America/Chicago")).toBe("1:30 am");
  expect(timeLabel("2026-03-08T08:30:00Z", "America/Chicago")).toBe("3:30 am");
});

test("a time taken a moment ago is explained and the open times are read again", () => {
  expect(
    reserveProblem(refused(409, "RESERVATION_TIME_UNAVAILABLE")),
  ).toMatchObject({ timeGone: true, text: /taken a moment ago/ });
  expect(reserveProblem(refused(409, "GUEST_LIMIT_EXCEEDED")).timeGone).toBe(
    true,
  );
});

test("other refusals say what to do", () => {
  expect(
    reserveProblem(refused(422, "PARTY_SIZE_NOT_ACCEPTED"), "(217) 555-0100")
      .text,
  ).toBe(
    "A party of this size cannot be booked online. Please call the restaurant on (217) 555-0100.",
  );
  expect(reserveProblem(refused(422, "RESERVATIONS_OFF")).text).toMatch(
    /not taking reservations online/,
  );
  expect(
    reserveProblem(refused(429, "RATE_LIMITED", { "Retry-After": "120" })).text,
  ).toBe("Too many tries from here. You can try again in 2 minutes.");
  expect(reserveProblem(new TypeError("offline")).text).toMatch(
    /will not book twice/,
  );
});

test("one attempt keeps one key, and a changed or finished one gets another", () => {
  const first = bookingKeyFor({ startsAt: "a", partySize: 2 });
  expect(bookingKeyFor({ startsAt: "a", partySize: 2 })).toBe(first);
  const changed = bookingKeyFor({ startsAt: "b", partySize: 2 });
  expect(changed).not.toBe(first);
  bookingDone();
  expect(bookingKeyFor({ startsAt: "b", partySize: 2 })).not.toBe(changed);
});
