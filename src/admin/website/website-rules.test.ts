import { describe, expect, it } from "vitest";
import type { Palette } from "@/storefront/theme/schema";
import {
  announcementFormOf,
  announcementRequest,
  brandRequest,
  buttonLook,
  checkAnnouncement,
  checkBrand,
  emptyAnnouncement,
  requestFrom,
  sameAnnouncement,
  shownWords,
  standing,
  typedColour,
  whenWords,
  withType,
} from "./website-rules";

const palette = {
  bg: "#FFFFFF",
  alt: "#F6F1EA",
  card: "#FFFFFF",
  ink: "#1C1917",
  mut: "#57534E",
  pri: "#B3261E",
  on: "#FFFFFF",
} as Palette;
const zone = "America/Chicago";

describe("the brand", () => {
  it("reads a colour as typed, with or without its #", () => {
    expect(typedColour("b3261e")).toBe("#B3261E");
    expect(typedColour(" #1b64be ")).toBe("#1B64BE");
    expect(typedColour("blue")).toBeUndefined();
    expect(typedColour("#12345")).toBeUndefined();
  });

  it("shows a colour on a button as the site will", () => {
    const look = buttonLook(palette, "#1B64BE");
    expect(look.background).toBe("#1B64BE");
    expect(look.readable).toBe(true);
    expect(Number(look.ratio)).toBeGreaterThanOrEqual(4.5);
    expect(look.shownAs).toBeUndefined();
  });

  it("says when the site has to darken a faint colour", () => {
    const look = buttonLook(palette, "#FFE08A");
    expect(look.shownAs).toMatch(/^#[0-9A-F]{6}$/);
    expect(look.background).toBe(look.shownAs);
    expect(look.readable).toBe(true);
  });

  it("uses the design's own colour when none is chosen", () => {
    expect(buttonLook(palette, undefined).background).toBe("#B3261E");
  });

  it("takes only full https addresses for the legal links", () => {
    expect(
      checkBrand({
        brandColor: "red",
        termsUrl: "namche.example/terms",
        privacyUrl: "http://namche.example/privacy",
      }),
    ).toEqual({
      brandColor: expect.stringContaining("#B3261E"),
      termsUrl: "Use a full address that starts with https://",
      privacyUrl: "Use a full address that starts with https://",
    });
    expect(
      checkBrand({
        brandColor: "",
        termsUrl: "",
        privacyUrl: "https://namche.example/privacy",
      }),
    ).toEqual({});
  });

  it("sends the whole brand and keeps the logo as it is", () => {
    expect(
      brandRequest(
        {
          brandColor: "#1b64be",
          termsUrl: " ",
          privacyUrl: "https://a.example/p",
        },
        { logoUrl: "https://photos.example/logo.png", brandColor: "#C2380F" },
      ),
    ).toEqual({
      brandColor: "#1B64BE",
      logoUrl: "https://photos.example/logo.png",
      termsUrl: undefined,
      privacyUrl: "https://a.example/p",
    });
  });
});

describe("an announcement's form", () => {
  it.each([
    ["OFFER", "HOME_PAGE", "ONCE_PER_VISIT"],
    ["ALERT", "EVERY_PAGE", "ONCE_PER_VISIT"],
    ["BAR", "EVERY_PAGE", "ALWAYS"],
  ] as const)(
    "starts a new %s from what the backend uses for it",
    (type, placement, frequency) => {
      const form = emptyAnnouncement(type);
      expect(form).toMatchObject({
        type,
        placement,
        frequency,
        published: false,
      });
    },
  );

  it("drops the code when the type is no longer an offer", () => {
    const offer = { ...emptyAnnouncement("OFFER"), promoCode: "MOMO18" };
    expect(withType(offer, "ALERT")).toMatchObject({
      type: "ALERT",
      placement: "EVERY_PAGE",
      promoCode: "",
    });
    expect(withType(offer, "OFFER").promoCode).toBe("MOMO18");
  });

  const good = {
    ...emptyAnnouncement("OFFER"),
    title: "Momo Monday",
    body: "Two plates for $18.",
  };
  it("takes a title and words, and nothing more is needed", () => {
    expect(checkAnnouncement(good, zone)).toEqual({});
    expect(checkAnnouncement(emptyAnnouncement(), zone)).toEqual({
      title: "Give it a title.",
      body: "Write what it says.",
    });
  });

  it("checks the order, the dates, the code and the button", () => {
    expect(
      checkAnnouncement(
        {
          ...good,
          type: "ALERT",
          priority: "1001",
          startDate: "2026-12-24",
          endDate: "2026-12-23",
          promoCode: "MOMO18",
          buttonLabel: "See the menu",
          buttonPath: "https://elsewhere.example",
        },
        zone,
      ),
    ).toEqual({
      priority: "Use a whole number from 0 to 1000.",
      endDate: "It has to end after it starts.",
      promoCode: "Only an offer can have a promo code.",
      buttonPath: expect.stringContaining("a page of your own site"),
    });
    expect(
      checkAnnouncement({ ...good, buttonPath: "//evil.example" }, zone),
    ).toMatchObject({ buttonLabel: "Say what the button reads." });
    expect(
      checkAnnouncement(
        { ...good, buttonLabel: "Go", buttonPath: "/\\evil" },
        zone,
      ).buttonPath,
    ).toBeDefined();
    // A path that tidies to another site's address is not a page of this one.
    for (const buttonPath of ["/.//evil.example", "/x/..//evil.example"])
      expect(
        checkAnnouncement({ ...good, buttonLabel: "Go", buttonPath }, zone)
          .buttonPath,
      ).toBeDefined();
    expect(
      checkAnnouncement(
        { ...good, buttonLabel: "Go", buttonPath: "/menu?x=1#top" },
        zone,
      ),
    ).toEqual({});
    expect(
      checkAnnouncement(
        { ...good, startTime: "09:00", promoCode: "TWO WORDS" },
        zone,
      ),
    ).toEqual({
      startDate: "Choose the day it starts, or clear the time.",
      promoCode: "A code has no spaces and at most 50 characters.",
    });
  });

  it("sends dates as moments in the location's own time", () => {
    const request = announcementRequest(
      {
        ...good,
        startDate: "2026-12-23",
        startTime: "",
        endDate: "2026-12-24",
        endTime: "16:00",
        daysOfWeek: ["SUNDAY", "MONDAY"],
        promoCode: " MOMO18 ",
        buttonLabel: "See the menu",
        buttonPath: "/menu",
        published: true,
      },
      zone,
      "https://photos.example/a.png",
    );
    expect(request).toMatchObject({
      type: "OFFER",
      // Midnight in Chicago is 06:00 UTC in winter.
      startsAt: "2026-12-23T06:00:00.000Z",
      endsAt: "2026-12-24T22:00:00.000Z",
      daysOfWeek: ["MONDAY", "SUNDAY"],
      promoCode: "MOMO18",
      button: { label: "See the menu", path: "/menu" },
      imageUrl: "https://photos.example/a.png",
      published: true,
    });
  });

  it("leaves out what is empty, and a code on anything but an offer", () => {
    const request = announcementRequest(
      { ...good, type: "BAR", promoCode: "MOMO18", buttonLabel: "Go" },
      zone,
      undefined,
    );
    expect(request.startsAt).toBeUndefined();
    expect(request.endsAt).toBeUndefined();
    expect(request.promoCode).toBeUndefined();
    expect(request.button).toBeUndefined();
    expect(request.imageUrl).toBeUndefined();
  });

  it("reads a saved one back into the same form", () => {
    const form = announcementFormOf(
      {
        id: "a1",
        type: "ALERT",
        title: "Closing early",
        body: "At 4 PM.",
        startsAt: "2026-12-23T06:00:00Z",
        endsAt: "2026-12-24T22:00:00Z",
        daysOfWeek: ["THURSDAY"],
        priority: 5,
        published: true,
      },
      zone,
    );
    expect(form).toMatchObject({
      type: "ALERT",
      placement: "EVERY_PAGE",
      frequency: "ONCE_PER_VISIT",
      priority: "5",
      startDate: "2026-12-23",
      startTime: "00:00",
      endDate: "2026-12-24",
      endTime: "16:00",
      daysOfWeek: ["THURSDAY"],
      published: true,
    });
  });
});

describe("an announcement in the list", () => {
  it("says where and how often it shows", () => {
    expect(
      shownWords({
        type: "OFFER",
        frequency: "ONCE_PER_VISIT",
        placement: "HOME_PAGE",
      }),
    ).toBe("Once per visit, home page");
    // Without rules of its own, its type's usual ones.
    expect(shownWords({ type: "BAR" })).toBe("Always, every page");
  });

  it("says when it shows", () => {
    expect(whenWords({ daysOfWeek: ["MONDAY"] }, zone)).toBe("Every Monday");
    expect(
      whenWords(
        { startsAt: "2026-12-23T06:00:00Z", endsAt: "2026-12-25T05:59:00Z" },
        zone,
      ),
    ).toBe("Dec 23 to Dec 24");
    expect(whenWords({ startsAt: "2026-12-23T06:00:00Z" }, zone)).toBe(
      "From Dec 23",
    );
    expect(
      whenWords(
        { daysOfWeek: ["SATURDAY", "SUNDAY"], endsAt: "2027-01-04T05:59:00Z" },
        zone,
      ),
    ).toBe("Sat, Sun · Until Jan 3");
    expect(whenWords({}, zone)).toBe("Always");
  });

  it("says where it stands now", () => {
    const now = new Date("2026-12-26T12:00:00Z");
    expect(standing({ published: false }, now)).toBe("draft");
    expect(standing({ published: true }, now)).toBe("on");
    expect(
      standing({ published: true, startsAt: "2026-12-27T00:00:00Z" }, now),
    ).toBe("soon");
    expect(
      standing({ published: true, endsAt: "2026-12-25T00:00:00Z" }, now),
    ).toBe("ended");
  });

  it("sends one back as it is, with only its switch changed", () => {
    const one = {
      id: "a1",
      type: "OFFER" as const,
      title: "Momo Monday",
      body: "Two plates.",
      promoCode: "MOMO18",
      button: { label: "See the menu", path: "/menu" },
      imageUrl: "https://photos.example/a.png",
      published: true,
    };
    expect(requestFrom(one, false)).toMatchObject({
      type: "OFFER",
      title: "Momo Monday",
      promoCode: "MOMO18",
      button: { label: "See the menu", path: "/menu" },
      imageUrl: "https://photos.example/a.png",
      published: false,
    });
    expect(requestFrom(one, false)).not.toHaveProperty("id");
  });

  it("knows whether someone else changed it", () => {
    const one = { id: "a1", title: "A", published: true };
    expect(
      sameAnnouncement(one, { published: true, title: "A", id: "a1" }),
    ).toBe(true);
    expect(sameAnnouncement(one, { ...one, title: "B" })).toBe(false);
  });
});
