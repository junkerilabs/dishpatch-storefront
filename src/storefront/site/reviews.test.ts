import { describe, expect, it } from "vitest";
import { readReviews } from "./reviews";

const review = (id: string, reviewedAt: string, rest = {}) => ({
  id,
  body: `Review ${id}`,
  reviewerName: "Asha",
  rating: 5,
  source: "GOOGLE" as const,
  reviewedAt,
  ...rest,
});

describe("the reviews the owner chose to show", () => {
  it("are newest first, each with its source and month", () => {
    const reviews = readReviews(
      [
        review("old", "2026-03-02T10:00:00Z"),
        review("new", "2026-11-20T10:00:00Z", { source: "YELP", rating: 4 }),
      ],
      "America/Chicago",
    );
    expect(reviews).toEqual([
      {
        id: "new",
        body: "Review new",
        name: "Asha",
        rating: 4,
        source: "Yelp",
        when: "November 2026",
      },
      {
        id: "old",
        body: "Review old",
        name: "Asha",
        rating: 5,
        source: "Google",
        when: "March 2026",
      },
    ]);
  });

  it("never include a hidden review, or one with no words", () => {
    expect(
      readReviews(
        [
          review("hidden", "2026-01-01T00:00:00Z", { hidden: true }),
          review("empty", "2026-01-01T00:00:00Z", { body: "  " }),
          { body: "No id" },
        ],
        undefined,
      ),
    ).toEqual([]);
  });

  it("name no source for a review from somewhere else", () => {
    const [other] = readReviews(
      [review("a", "2026-01-01T00:00:00Z", { source: "OTHER" })],
      undefined,
    );
    expect(other.source).toBeUndefined();
  });

  it("show no stars for a rating outside 1 to 5, and no date for a bad one", () => {
    const [odd] = readReviews(
      [review("a", "not a date", { rating: 11 })],
      undefined,
    );
    expect(odd.rating).toBeUndefined();
    expect(odd.when).toBeUndefined();
  });

  it("stop at six", () => {
    const many = Array.from({ length: 9 }, (_, n) =>
      review(`r${n}`, `2026-01-0${n + 1}T00:00:00Z`),
    );
    expect(readReviews(many, undefined)).toHaveLength(6);
    expect(readReviews(undefined, undefined)).toEqual([]);
  });
});
