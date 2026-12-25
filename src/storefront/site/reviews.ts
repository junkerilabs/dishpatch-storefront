import { listReviews } from "@/api/generated/endpoints/review-controller/review-controller";
import type { ReviewResponse } from "@/api/generated/model";

/** A guest's review as the home page shows it. */
export type Review = {
  id: string;
  body: string;
  name?: string;
  /** 1 to 5, or absent. */
  rating?: number;
  /** Where the review was left, such as "Google". */
  source?: string;
  /** "March 2026". */
  when?: string;
};

const sources: Record<string, string> = { GOOGLE: "Google", YELP: "Yelp" };

/**
 * The reviews the owner chose to show, newest first. One the owner has
 * hidden, or one with no words, is never shown.
 */
export function readReviews(
  reviews: ReviewResponse[] | undefined,
  timeZone: string | undefined,
  most = 6,
): Review[] {
  return (reviews ?? [])
    .filter((review) => review.id && review.body?.trim() && !review.hidden)
    .sort((a, b) => (b.reviewedAt ?? "").localeCompare(a.reviewedAt ?? ""))
    .slice(0, most)
    .map((review) => {
      const at = review.reviewedAt ? new Date(review.reviewedAt) : undefined;
      const rating = Math.round(review.rating ?? 0);
      const source = sources[review.source ?? ""];
      return {
        id: review.id ?? "",
        body: review.body?.trim() ?? "",
        ...(review.reviewerName ? { name: review.reviewerName } : {}),
        ...(rating >= 1 && rating <= 5 ? { rating } : {}),
        ...(source ? { source } : {}),
        ...(at && !Number.isNaN(at.getTime())
          ? {
              when: new Intl.DateTimeFormat("en-US", {
                timeZone,
                month: "long",
                year: "numeric",
              }).format(at),
            }
          : {}),
      };
    });
}

export async function getReviews(
  locationId: string | undefined,
  timeZone: string | undefined,
): Promise<Review[]> {
  if (!locationId) return [];
  const page = await listReviews(locationId, {
    size: 6,
    sort: ["reviewedAt,desc"],
  });
  return readReviews(page.data.content, timeZone);
}
