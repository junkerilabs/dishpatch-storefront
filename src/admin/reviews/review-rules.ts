import type { AddReviewRequest, ReviewResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { problemText } from "../problems";
import { clockIn, momentOf } from "../promos/promo-rules";

// The words and checks of the reviews an owner copies from other sites.
// Guests do not post reviews here and nothing waits for approval: a review is
// on the site or hidden, and that is all.

export type Source = AddReviewRequest["source"];
export const sources: readonly { value: Source; label: string }[] = [
  { value: "GOOGLE", label: "Google" },
  { value: "YELP", label: "Yelp" },
  { value: "OTHER", label: "Other" },
];
export const sourceWords = (source: ReviewResponse["source"]) =>
  sources.find(({ value }) => value === source)?.label ?? "Other";

export const maxName = 100;
export const maxBody = 5000;

export type ReviewForm = {
  name: string;
  /** "1" to "5", or empty until one is picked. */
  rating: string;
  body: string;
  /** "2026-12-21", on the location's clock. */
  date: string;
  source: Source;
  /** Unticked, the review is added and hidden at once. */
  show: boolean;
};
export type FormErrors = Partial<Record<keyof ReviewForm, string>>;

export const emptyForm = (now: Date, timeZone: string): ReviewForm => ({
  name: "",
  rating: "",
  body: "",
  date: clockIn(now, timeZone).date,
  source: "GOOGLE",
  show: true,
});

/**
 * Checks the form as the backend will. A review's day becomes noon on the
 * location's clock, or now for today before noon: the backend refuses a
 * time that has not come yet.
 */
export function checkForm(
  form: ReviewForm,
  now: Date,
  timeZone: string,
): { request?: AddReviewRequest; errors: FormErrors } {
  const errors: FormErrors = {};
  const name = form.name.trim();
  if (!name) errors.name = "Enter the reviewer’s name.";
  else if (name.length > maxName)
    errors.name = `Use ${maxName} characters or fewer.`;
  const rating = Number(form.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5)
    errors.rating = "Choose a rating.";
  // Their words exactly: only the space around them is taken off.
  const body = form.body.trim();
  if (!body) errors.body = "Enter the review.";
  else if (body.length > maxBody)
    errors.body = `Use ${maxBody.toLocaleString("en-US")} characters or fewer.`;
  const noon = momentOf(form.date, "12:00", timeZone);
  if (!noon) errors.date = "Enter the date posted.";
  else if (form.date > clockIn(now, timeZone).date)
    errors.date = "The date can’t be in the future.";
  if (Object.keys(errors).length > 0 || !noon) return { errors };
  return {
    errors,
    request: {
      reviewerName: name,
      rating,
      body,
      reviewedAt: (noon > now ? now : noon).toISOString(),
      source: form.source,
    },
  };
}

/** "Google · Dec 19, 2026" */
export function postedWords(review: ReviewResponse, timeZone: string) {
  const day = review.reviewedAt
    ? new Intl.DateTimeFormat("en-US", {
        timeZone,
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(new Date(review.reviewedAt))
    : "";
  return [sourceWords(review.source), day].filter(Boolean).join(" · ");
}

/** "64 of 5,000 characters" */
export const lengthWords = (body: string) =>
  `${body.trim().length.toLocaleString("en-US")} of ${maxBody.toLocaleString("en-US")} characters`;

/** What to tell the person when the backend refuses. */
export function reviewProblem(error: unknown): string {
  if (error instanceof ApiProblem) {
    if (error.status === 404) return "This review was already removed.";
    if (error.status === 412)
      return "Someone else changed this review. Try again.";
  }
  return problemText(error);
}
