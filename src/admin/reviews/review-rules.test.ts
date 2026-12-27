import { describe, expect, it } from "vitest";
import { ApiProblem } from "@/api/http";
import {
  checkForm,
  emptyForm,
  lengthWords,
  postedWords,
  type ReviewForm,
  reviewProblem,
  sourceWords,
} from "./review-rules";

const chicago = "America/Chicago";
// 9:00 in the morning in Chicago.
const now = new Date("2026-12-21T15:00:00Z");
const form = (patch: Partial<ReviewForm> = {}): ReviewForm => ({
  ...emptyForm(now, chicago),
  name: "Meera J.",
  rating: "5",
  body: "Thali for two fed three of us.",
  ...patch,
});

describe("the form", () => {
  it("starts on today at the location, Google, shown", () => {
    expect(emptyForm(new Date("2026-12-22T03:00:00Z"), chicago)).toEqual({
      name: "",
      rating: "",
      body: "",
      date: "2026-12-21",
      source: "GOOGLE",
      show: true,
    });
  });

  it("builds the request with their words as they are", () => {
    const { request, errors } = checkForm(
      form({
        body: "  Best momo!!  so   good\nwould come again ",
        date: "2026-12-19",
        source: "YELP",
      }),
      now,
      chicago,
    );
    expect(errors).toEqual({});
    expect(request).toEqual({
      reviewerName: "Meera J.",
      rating: 5,
      body: "Best momo!!  so   good\nwould come again",
      // Noon in Chicago on the day it was posted.
      reviewedAt: "2026-12-19T18:00:00.000Z",
      source: "YELP",
    });
  });

  it("never sends a time that has not come: today before noon is now", () => {
    expect(checkForm(form(), now, chicago).request?.reviewedAt).toBe(
      now.toISOString(),
    );
  });

  it("asks for a name, stars, words and a day that has come", () => {
    const { request, errors } = checkForm(
      form({ name: " ", rating: "", body: "", date: "2026-12-22" }),
      now,
      chicago,
    );
    expect(request).toBeUndefined();
    expect(errors).toEqual({
      name: "Give the reviewer’s name as it was posted.",
      rating: "Choose the stars they gave, from 1 to 5.",
      body: "Paste what they wrote.",
      date: "That day has not come yet.",
    });
    expect(checkForm(form({ date: "" }), now, chicago).errors.date).toBe(
      "Give the day it was posted.",
    );
    expect(checkForm(form({ rating: "6" }), now, chicago).errors.rating).toBe(
      "Choose the stars they gave, from 1 to 5.",
    );
    expect(
      checkForm(form({ body: "x".repeat(5001) }), now, chicago).errors.body,
    ).toBe("A review is at most 5,000 characters.");
    expect(
      checkForm(form({ name: "x".repeat(101) }), now, chicago).errors.name,
    ).toBe("A name is at most 100 characters.");
  });
});

describe("words", () => {
  it("says where and when a review was posted, on the location's clock", () => {
    expect(
      postedWords(
        { source: "GOOGLE", reviewedAt: "2026-12-20T03:00:00Z" },
        chicago,
      ),
    ).toBe("Google · Dec 19, 2026");
    expect(postedWords({ source: "OTHER" }, chicago)).toBe("Other");
    expect(sourceWords("YELP")).toBe("Yelp");
    expect(sourceWords(undefined)).toBe("Other");
  });

  it("counts the characters", () => {
    expect(lengthWords(" Thali for two. ")).toBe("14 of 5,000 characters");
  });

  it("has words for the backend's refusals", () => {
    const problem = (status: number) =>
      new ApiProblem(
        { code: "X", title: "x", status },
        new Response(null, { status }),
      );
    expect(reviewProblem(problem(404))).toMatch(/no longer there/);
    expect(reviewProblem(problem(412))).toMatch(/Someone else changed/);
    expect(reviewProblem(problem(403))).toBe("Your role does not allow this.");
  });
});
