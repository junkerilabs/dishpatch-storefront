import { beforeEach, expect, test } from "vitest";
import {
  nothingSeen,
  pageKind,
  readSeen,
  sitePath,
  toShow,
  withClosed,
} from "./announce-rules";

const one = (id: string, more: object = {}) => ({
  id,
  title: `Title ${id}`,
  type: "OFFER" as const,
  placement: "EVERY_PAGE" as const,
  frequency: "ALWAYS" as const,
  priority: 0,
  ...more,
});
const ids = (list: { id?: string }[]) => list.map((each) => each.id);
const today = "2026-03-14";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

test("pages are told apart, and checkout and payment are their own kind", () => {
  expect(pageKind("/")).toBe("home");
  expect(pageKind("/menu")).toBe("menu");
  expect(pageKind("/checkout")).toBe("paying");
  expect(pageKind("/orders/lookup")).toBe("paying");
  expect(pageKind("/contact")).toBe("other");
});

test("each type shows as itself: offers and alerts as pop-ups, a bar as the bar", () => {
  const shown = toShow(
    [
      one("offer"),
      one("alert", { type: "ALERT" }),
      one("bar", { type: "BAR" }),
    ],
    "home",
    nothingSeen,
    today,
  );
  expect(ids(shown.popups)).toEqual(["offer", "alert"]);
  expect(shown.bar?.id).toBe("bar");
});

test("each shows only where its placement says", () => {
  const all = [
    one("every"),
    one("home", { placement: "HOME_PAGE" }),
    one("menu", { placement: "MENU_PAGE" }),
  ];
  const on = (page: Parameters<typeof toShow>[1]) =>
    ids(toShow(all, page, nothingSeen, today).popups);
  expect(on("home")).toEqual(["every", "home"]);
  expect(on("menu")).toEqual(["every", "menu"]);
  expect(on("other")).toEqual(["every"]);
  // Nothing opens over checkout or payment, a bar included.
  expect(on("paying")).toEqual([]);
  expect(
    toShow([one("bar", { type: "BAR" })], "paying", nothingSeen, today).bar,
  ).toBeUndefined();
});

test("the highest priority shows first, and the backend's order breaks a tie", () => {
  expect(
    ids(
      toShow(
        [
          one("low", { priority: 1 }),
          one("first-of-two", { priority: 5 }),
          one("top", { priority: 900 }),
          one("second-of-two", { priority: 5 }),
        ],
        "home",
        nothingSeen,
        today,
      ).popups,
    ),
  ).toEqual(["top", "first-of-two", "second-of-two", "low"]);
});

test("each shows as often as its frequency says once it has been closed", () => {
  const all = [
    one("always"),
    one("visit", { frequency: "ONCE_PER_VISIT" }),
    one("day", { frequency: "ONCE_PER_DAY" }),
    one("once", { frequency: "ONCE" }),
    one("later", { frequency: "A_FREQUENCY_ADDED_LATER" }),
  ];
  let seen = nothingSeen;
  for (const each of all) seen = withClosed(seen, each.id, today);
  // Later the same visit.
  expect(ids(toShow(all, "home", seen, today).popups)).toEqual([
    "always",
    "later",
  ]);
  // A new visit the same day: what the device kept, read again.
  sessionStorage.clear();
  expect(ids(toShow(all, "home", readSeen(), today).popups)).toEqual([
    "always",
    "visit",
    "later",
  ]);
  // The next day.
  expect(ids(toShow(all, "home", readSeen(), "2026-03-15").popups)).toEqual([
    "always",
    "visit",
    "day",
    "later",
  ]);
});

test("what the device kept is read with care", () => {
  localStorage.setItem("dishpatch.announcements", '{"a":"2026-03-14","b":7}');
  sessionStorage.setItem("dishpatch.announcements.visit", "not json");
  expect(readSeen()).toEqual({ days: { a: "2026-03-14" }, visit: [] });
});

test("a button opens only a page of the same site", () => {
  expect(sitePath("/menu")).toBe("/menu");
  expect(sitePath("/menu?item=1#top")).toBe("/menu?item=1#top");
  for (const path of [
    "https://evil.example/",
    "//evil.example",
    "/\\evil.example",
    "/.//evil.example",
    "/x/..//evil.example",
    "javascript:alert(1)",
    "menu",
    undefined,
  ])
    expect(sitePath(path)).toBeUndefined();
});
