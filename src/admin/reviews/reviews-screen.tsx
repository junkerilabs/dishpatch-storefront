"use client";

import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { PlusIcon, StarIcon, XIcon } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { etagOf, ifMatch } from "@/api/etag";
import {
  addReview,
  getReview,
  removeReview,
  updateReview,
  useListReviews,
} from "@/api/generated/endpoints/review-controller/review-controller";
import type { ReviewResponse } from "@/api/generated/model";
import { useSession } from "@/api/session";
import { Button, buttonClass, IconButton } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Check, Field, Input, Textarea } from "@/components/admin/field";
import { FilterSelect } from "@/components/admin/filters";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { Pager } from "@/components/admin/pager";
import { Pick } from "@/components/admin/pick";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Segmented } from "@/components/admin/segmented";
import { StatBand } from "@/components/admin/stat-band";
import { Switch } from "@/components/admin/switch";
import { readReviews } from "@/storefront/site/reviews";
import { useMyLocations, useScreenLocation } from "../locations";
import { worksHere } from "../permissions";
import {
  checkForm,
  emptyForm,
  type FormErrors,
  lengthWords,
  postedWords,
  type ReviewForm,
  reviewProblem,
  sources,
} from "./review-rules";

const pageSize = 10;
const sort = ["reviewedAt,desc"];

function Stars({ rating }: { rating: number }) {
  return (
    <span
      role="img"
      aria-label={`${rating} out of 5 stars`}
      className="inline-flex gap-0.5"
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <StarIcon
          key={star}
          aria-hidden="true"
          className={cn("size-4", star <= rating && "fill-current")}
        />
      ))}
    </span>
  );
}

/** What guests said elsewhere, copied here by the owner for their site. */
export function ReviewsScreen() {
  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const { location: chosen, ready } = useScreenLocation();
  const { locations } = useMyLocations(profile);
  const queries = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();

  // Reviews belong to one location: the one on screen, or the first.
  const location = chosen ?? locations[0];
  const locationId = location?.id ?? "";
  const timeZone = location?.timeZone ?? "UTC";
  const view = search.get("view") === "site" ? "site" : "all";
  const page = Math.max(1, Number(search.get("page")) || 1);
  const href = (patch: {
    view?: "all" | "site";
    page?: number;
    location?: string;
  }) => {
    const next = new URLSearchParams(search);
    const to = { view, page: 1, ...patch };
    if (to.view === "site") next.set("view", "site");
    else next.delete("view");
    if (to.page > 1) next.set("page", String(to.page));
    else next.delete("page");
    if (patch.location) next.set("location", patch.location);
    const query = next.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  const enabled = ready && locationId !== "";
  const list = useListReviews(
    locationId,
    { includeHidden: view === "all", page: page - 1, size: pageSize, sort },
    { query: { enabled } },
  );
  // The storefront's own request: the newest six that are on the site.
  const onSite = useListReviews(
    locationId,
    { size: 6, sort },
    { query: { enabled } },
  );
  const everything = useListReviews(
    locationId,
    { includeHidden: true, size: 1, sort },
    { query: { enabled } },
  );
  const reviews = list.data?.data.content;
  const shownCount = onSite.data?.data.page?.totalElements;
  const allCount = everything.data?.data.page?.totalElements;
  const newest = everything.data?.data.content?.[0];
  const preview = readReviews(onSite.data?.data.content, timeZone);

  const [busy, setBusy] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [said, setSaid] = useState("");
  const [removing, setRemoving] = useState<ReviewResponse>();
  const [removeError, setRemoveError] = useState<unknown>();
  const refresh = () =>
    queries.invalidateQueries({
      predicate: ({ queryKey }) =>
        typeof queryKey[0] === "string" && queryKey[0].includes("/reviews"),
    });

  /** Hides or shows one review, with the version it has right now. */
  async function turn(review: ReviewResponse, hidden: boolean) {
    const id = review.id ?? "";
    setBusy(id);
    setProblem(undefined);
    try {
      const current = await getReview(locationId, id);
      await updateReview(locationId, id, { hidden }, ifMatch(etagOf(current)));
      setSaid(
        hidden
          ? `${review.reviewerName}’s review is hidden. It is kept here and is not on the site.`
          : `${review.reviewerName}’s review is on the site.`,
      );
    } catch (error) {
      setProblem(reviewProblem(error));
    } finally {
      await refresh();
      setBusy(undefined);
    }
  }

  async function remove() {
    if (!removing?.id) return;
    setBusy(removing.id);
    setRemoveError(undefined);
    try {
      await removeReview(locationId, removing.id);
      setSaid(`${removing.reviewerName}’s review is removed.`);
      setRemoving(undefined);
      await refresh();
    } catch (error) {
      setRemoveError(error);
    } finally {
      setBusy(undefined);
    }
  }

  const stats = [
    ...(shownCount !== undefined
      ? [
          {
            label: "On your site",
            value: shownCount.toLocaleString("en-US"),
            note:
              allCount !== undefined
                ? `of ${allCount.toLocaleString("en-US")} added for ${location?.name}`
                : undefined,
          },
        ]
      : []),
    ...(shownCount !== undefined && allCount !== undefined
      ? [
          {
            label: "Hidden",
            value: (allCount - shownCount).toLocaleString("en-US"),
            note: "kept here, not on the site",
          },
        ]
      : []),
    ...(newest?.reviewedAt
      ? [
          {
            label: "Newest",
            value: new Intl.DateTimeFormat("en-US", {
              timeZone,
              month: "short",
              day: "numeric",
            }).format(new Date(newest.reviewedAt)),
            note: postedWords(newest, timeZone),
          },
        ]
      : []),
  ];

  return (
    <PageMain>
      <PageHeader
        title="Reviews"
        sub="What guests said elsewhere, shown in the reviews section of your site"
      >
        {locations.length > 1 ? (
          <FilterSelect
            aria-label="Location"
            value={locationId}
            onChange={(event) =>
              router.push(href({ location: event.target.value }))
            }
          >
            {locations.map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}
              </option>
            ))}
          </FilterSelect>
        ) : null}
        {worksHere(profile) ? (
          <a href="#add-review" className={buttonClass("primary")}>
            <PlusIcon aria-hidden="true" className="size-[18px]" />
            Add a review
          </a>
        ) : null}
      </PageHeader>
      {stats.length > 0 ? (
        <StatBand label={`Reviews for ${location?.name}`} stats={stats} />
      ) : null}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-[clamp(14px,1.8vw,20px)] lg:grid-cols-[minmax(0,1.5fr)_minmax(300px,1fr)]">
        <Card aria-labelledby="review-list" className="min-w-0">
          <CardHead
            id="review-list"
            title={`Reviews for ${location?.name ?? "this location"}`}
            sub="Newest first. There is no approval queue: a review is on the site or hidden."
          >
            <Segmented
              label="Which reviews to list"
              value={view}
              onChange={(next) => router.push(href({ view: next }))}
              options={[
                { value: "all", label: "All" },
                { value: "site", label: "On the site" },
              ]}
            />
          </CardHead>
          <p aria-live="polite" className="sr-only">
            {said}
          </p>
          {problem ? (
            <div className="px-4 pb-3">
              <Notice tone="bad" title="That did not work">
                <p>{problem}</p>
              </Notice>
            </div>
          ) : null}
          {list.error ? (
            <div className="px-4 pb-4">
              <ProblemNotice
                error={list.error}
                title="The reviews could not be loaded"
                onRetry={() => list.refetch()}
              />
            </div>
          ) : !reviews ? (
            <p className="text-mut px-4 pb-4 text-sm">Loading the reviews…</p>
          ) : reviews.length === 0 ? (
            <p className="text-mut px-4 pb-4 text-sm">
              {view === "site"
                ? "No review is on the site."
                : "No reviews yet. Add one a guest has already posted elsewhere."}
            </p>
          ) : (
            <ul className="divide-line border-line m-0 list-none divide-y border-t p-0">
              {reviews.map((review) => (
                <li
                  key={review.id}
                  className={cn(
                    "flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3",
                    review.hidden && "bg-soft",
                  )}
                >
                  <div className="min-w-0 flex-[1_1_260px]">
                    <p className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      <Stars rating={review.rating ?? 0} />
                      <span className="font-bold">{review.reviewerName}</span>
                      <span className="text-mut text-sm">
                        {postedWords(review, timeZone)}
                      </span>
                    </p>
                    <p
                      className={cn(
                        "mt-1 whitespace-pre-line",
                        review.hidden && "text-mut",
                      )}
                    >
                      {review.body}
                    </p>
                  </div>
                  <div className="flex flex-none items-center gap-2">
                    <span aria-hidden="true" className="text-sm font-bold">
                      {review.hidden ? "Hidden" : "On the site"}
                    </span>
                    <Switch
                      label={`${review.reviewerName}’s review is on the site`}
                      checked={!review.hidden}
                      disabled={busy !== undefined}
                      onClick={() => turn(review, !review.hidden)}
                    />
                    <IconButton
                      label={`Remove ${review.reviewerName}’s review`}
                      disabled={busy !== undefined}
                      onClick={() => {
                        setRemoveError(undefined);
                        setRemoving(review);
                      }}
                    >
                      <XIcon aria-hidden="true" />
                    </IconButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Pager
            page={list.data?.data.page}
            shown={reviews?.length ?? 0}
            noun="reviews"
            href={(number) => href({ page: number })}
          />
        </Card>

        <div className="grid min-w-0 gap-[clamp(14px,1.8vw,20px)]">
          <div>
            {worksHere(profile) ? (
              <AddReview
                key={locationId}
                locationId={locationId}
                locationName={location?.name ?? "this location"}
                timeZone={timeZone}
                onAdded={async (words) => {
                  setSaid(words);
                  await refresh();
                }}
              />
            ) : null}
          </div>
          <Card aria-labelledby="review-preview">
            <CardHead
              id="review-preview"
              title="On your site"
              sub="The reviews section shows the newest six that are switched on, like this. Hidden ones stay in this list and nowhere else."
            >
              <a
                href="/"
                target="_blank"
                rel="noreferrer"
                className="text-sm font-bold whitespace-nowrap underline underline-offset-[3px]"
              >
                See the site
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </CardHead>
            <div className="grid gap-3 px-4 pb-4">
              {preview.length === 0 ? (
                <p className="text-mut text-sm">
                  With no review switched on, your site leaves the section out.
                </p>
              ) : (
                preview.map((review) => (
                  <figure
                    key={review.id}
                    className="bg-soft m-0 grid gap-2 rounded-md p-3.5"
                  >
                    {review.rating ? <Stars rating={review.rating} /> : null}
                    <blockquote className="m-0 whitespace-pre-line">
                      {review.body}
                    </blockquote>
                    <figcaption className="text-sm font-bold">
                      {review.name ?? "A guest"}
                      <span className="text-mut font-normal">
                        {" · "}
                        {[review.source && `on ${review.source}`, review.when]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                    </figcaption>
                  </figure>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={removing !== undefined}
        title={`Remove ${removing?.reviewerName ?? "this"}’s review?`}
        action="Remove review"
        busyAction="Removing…"
        busy={busy !== undefined}
        error={removeError}
        errorTitle="The review was not removed"
        onConfirm={() => void remove()}
        onClose={() => setRemoving(undefined)}
      >
        <p>
          It is taken off this list and off your site, and cannot be brought
          back; you would have to add it again. To keep it but not show it, hide
          it instead.
        </p>
      </ConfirmDialog>
    </PageMain>
  );
}

/** The form for one review a guest already posted somewhere else. */
function AddReview({
  locationId,
  locationName,
  timeZone,
  onAdded,
}: {
  locationId: string;
  locationName: string;
  timeZone: string;
  onAdded: (words: string) => Promise<void>;
}) {
  const [typed, setTyped] = useState<ReviewForm>();
  const [fresh] = useState(() => new Date());
  const form = typed ?? emptyForm(fresh, timeZone);
  const [errors, setErrors] = useState<FormErrors>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState<string>();
  const set = <K extends keyof ReviewForm>(field: K, value: ReviewForm[K]) => {
    setTyped({ ...form, [field]: value });
    setDone(undefined);
  };

  async function add() {
    const checked = checkForm(form, new Date(), timeZone);
    setErrors(checked.errors);
    setProblem(undefined);
    setDone(undefined);
    if (!checked.request) return;
    setBusy(true);
    try {
      const added = await addReview(locationId, checked.request);
      let words = `${checked.request.reviewerName}’s review is added and is on the site.`;
      if (!form.show) {
        // The backend adds every review as shown; this one is hidden at once.
        await updateReview(
          locationId,
          added.data.id ?? "",
          { hidden: true },
          ifMatch(etagOf(added)),
        );
        words = `${checked.request.reviewerName}’s review is added and hidden. Switch it on when you want it on the site.`;
      }
      setTyped(undefined);
      setDone(words);
      await onAdded(words);
    } catch (error) {
      setProblem(reviewProblem(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card aria-labelledby="add-review" className="scroll-mt-4">
      <CardHead
        id="add-review"
        title="Add a review"
        sub="Copy one a guest already posted. Use their words exactly: do not shorten, correct or improve them."
      />
      <fieldset
        disabled={busy || !locationId}
        className="m-0 grid min-w-0 gap-4 border-0 px-4 pb-4"
      >
        {done ? (
          <Notice tone="ok">
            <p>{done}</p>
          </Notice>
        ) : null}
        {problem ? (
          <Notice tone="bad" title="The review was not added">
            <p>{problem}</p>
          </Notice>
        ) : null}
        <Field label="Reviewer’s name" error={errors.name}>
          {(props) => (
            <Input
              {...props}
              value={form.name}
              maxLength={100}
              autoComplete="off"
              onChange={(event) => set("name", event.target.value)}
            />
          )}
        </Field>
        <Pick
          label="Rating"
          value={form.rating as "1" | "2" | "3" | "4" | "5" | undefined}
          error={errors.rating}
          onChange={(next) => set("rating", next)}
          options={(["1", "2", "3", "4", "5"] as const).map((value) => ({
            value,
            label: (
              <>
                {value}
                <span className="sr-only">
                  {value === "1" ? " star" : " stars"}
                </span>
              </>
            ),
          }))}
        />
        <Field
          label="What they wrote"
          hint={lengthWords(form.body)}
          error={errors.body}
        >
          {(props) => (
            <Textarea
              {...props}
              rows={4}
              value={form.body}
              onChange={(event) => set("body", event.target.value)}
            />
          )}
        </Field>
        <Field
          label="Date posted"
          hint={`For ${locationName}. Change the location at the top of the page.`}
          error={errors.date}
        >
          {(props) => (
            <Input
              {...props}
              type="date"
              value={form.date}
              onChange={(event) => set("date", event.target.value)}
            />
          )}
        </Field>
        <Pick
          label="Where it was posted"
          value={form.source}
          onChange={(next) => set("source", next)}
          options={sources}
        />
        <Check
          label="Show it on the site straight away"
          checked={form.show}
          onChange={(event) => set("show", event.target.checked)}
        />
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" busy={busy} onClick={() => void add()}>
            {busy ? "Adding…" : "Add review"}
          </Button>
          <Button
            onClick={() => {
              setTyped(undefined);
              setErrors({});
              setProblem(undefined);
              setDone(undefined);
            }}
          >
            Clear
          </Button>
        </div>
      </fieldset>
    </Card>
  );
}
