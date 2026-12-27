import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { ReviewsScreen } from "./reviews-screen";

const address = { search: "" };
const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/reviews",
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => ({ push, replace: vi.fn() }),
}));
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => ({
    status: "signedIn",
    profile: { id: "p", roles: ["OWNER"], managedLocationIds: ["loc"] },
  }),
}));

type Row = Record<string, unknown> & {
  id: string;
  hidden: boolean;
  version: number;
  reviewedAt: string;
};
let reviews: Row[];
let calls: { what: string; body?: unknown; ifMatch?: string | null }[];
let stale: boolean;
let places: { id: string; name: string; timeZone: string }[];

beforeEach(() => {
  address.search = "";
  push.mockClear();
  calls = [];
  stale = false;
  places = [{ id: "loc", name: "Downtown", timeZone: "America/Chicago" }];
  reviews = [
    {
      id: "r1",
      reviewerName: "Hannah W.",
      rating: 5,
      body: "Best momo I have had outside Kathmandu.",
      source: "GOOGLE",
      reviewedAt: "2026-12-19T18:00:00Z",
      hidden: false,
      version: 0,
    },
    {
      id: "r2",
      reviewerName: "Carol D.",
      rating: 2,
      body: "Waited forty minutes.",
      source: "YELP",
      reviewedAt: "2026-12-09T18:00:00Z",
      hidden: true,
      version: 3,
    },
  ];
  const note = async (what: string, request: Request) => {
    calls.push({
      what,
      body: await request
        .clone()
        .json()
        .catch(() => undefined),
      ifMatch: request.headers.get("If-Match"),
    });
    return calls.at(-1)?.body as Record<string, unknown>;
  };
  const etag = (review: Row) => ({ ETag: `"${review.version}"` });
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({ content: places }),
    ),
    http.get("*/api/v1/locations/:loc/reviews", ({ request }) => {
      const search = new URL(request.url).searchParams;
      const content = reviews
        .filter(
          (review) => search.get("includeHidden") === "true" || !review.hidden,
        )
        .sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt));
      const size = Number(search.get("size") ?? 20);
      return HttpResponse.json({
        content: content.slice(0, size),
        page: {
          number: 0,
          size,
          totalElements: content.length,
          totalPages: 1,
        },
      });
    }),
    http.get("*/api/v1/locations/:loc/reviews/:id", ({ params }) => {
      const review = reviews.find((one) => one.id === params.id);
      return review
        ? HttpResponse.json(review, { headers: etag(review) })
        : HttpResponse.json({}, { status: 404 });
    }),
    http.post(
      "*/api/v1/locations/:loc/reviews",
      async ({ request, params }) => {
        const body = await note(`add ${params.loc}`, request);
        const review = { ...body, id: "new", hidden: false, version: 0 } as Row;
        reviews.push(review);
        return HttpResponse.json(review, {
          status: 201,
          headers: etag(review),
        });
      },
    ),
    http.patch(
      "*/api/v1/locations/:loc/reviews/:id",
      async ({ request, params }) => {
        const body = await note(`change ${params.id}`, request);
        const review = reviews.find((one) => one.id === params.id);
        if (!review) return HttpResponse.json({}, { status: 404 });
        if (stale || request.headers.get("If-Match") !== `"${review.version}"`)
          return HttpResponse.json(
            { code: "PRECONDITION_FAILED" },
            { status: 412 },
          );
        review.hidden = Boolean(body.hidden);
        review.version += 1;
        return HttpResponse.json(review, { headers: etag(review) });
      },
    ),
    http.delete(
      "*/api/v1/locations/:loc/reviews/:id",
      async ({ request, params }) => {
        await note(`remove ${params.id}`, request);
        reviews = reviews.filter((one) => one.id !== params.id);
        return new HttpResponse(null, { status: 204 });
      },
    ),
  );
});

const show = () =>
  render(
    <Providers>
      <ReviewsScreen />
    </Providers>,
  );
const listed = async () =>
  within(await screen.findByRole("region", { name: "Reviews for Downtown" }));

it("lists the reviews, on the site and hidden, with the server's counts", async () => {
  show();
  const list = await listed();
  const hannah = (await list.findByText("Hannah W.")).closest(
    "li",
  ) as HTMLElement;
  expect(within(hannah).getByText("Google · Dec 19, 2026")).toBeVisible();
  expect(
    within(hannah).getByRole("img", { name: "5 out of 5 stars" }),
  ).toBeVisible();
  expect(
    within(hannah).getByRole("switch", {
      name: "Hannah W.’s review is on the site",
    }),
  ).toBeChecked();
  const carol = list.getByText("Carol D.").closest("li") as HTMLElement;
  expect(within(carol).getByText("Hidden")).toBeVisible();
  expect(
    within(carol).getByRole("switch", {
      name: "Carol D.’s review is on the site",
    }),
  ).not.toBeChecked();
  expect(
    list.getByText(
      /There is no approval queue: a review is on the site or hidden/,
    ),
  ).toBeVisible();

  // Counts come from the server; it gives no average, so none is shown.
  const stats = await screen.findByLabelText("Reviews for Downtown", {
    selector: "dl",
  });
  await within(stats).findByText("of 2 added for Downtown");
  expect(within(stats).getByText("On your site").nextSibling).toHaveTextContent(
    "1",
  );
  expect(within(stats).getByText("Hidden").nextSibling).toHaveTextContent("1");
  expect(within(stats).getByText("Dec 19")).toBeVisible();
  expect(screen.queryByText(/Average/)).toBeNull();
});

it("previews what the site shows: only what is switched on", async () => {
  show();
  const preview = within(
    await screen.findByRole("region", { name: "On your site" }),
  );
  expect(
    await preview.findByText("Best momo I have had outside Kathmandu."),
  ).toBeVisible();
  expect(preview.getByText("Hannah W.")).toBeVisible();
  expect(preview.getByText("· on Google, December 2026")).toBeVisible();
  expect(preview.queryByText("Waited forty minutes.")).toBeNull();
});

it("hides a review with the version it has now, and shows it again", async () => {
  const user = userEvent.setup();
  show();
  const list = await listed();
  await user.click(
    await list.findByRole("switch", {
      name: "Hannah W.’s review is on the site",
    }),
  );
  await waitFor(() =>
    expect(calls).toContainEqual({
      what: "change r1",
      body: { hidden: true },
      ifMatch: '"0"',
    }),
  );
  await waitFor(() =>
    expect(
      list.getByRole("switch", { name: "Hannah W.’s review is on the site" }),
    ).not.toBeChecked(),
  );
  // With nothing switched on, the site leaves the section out.
  expect(
    await screen.findByText(
      "With no review switched on, your site leaves the section out.",
    ),
  ).toBeVisible();
  await user.click(
    list.getByRole("switch", { name: "Carol D.’s review is on the site" }),
  );
  await waitFor(() =>
    expect(calls).toContainEqual({
      what: "change r2",
      body: { hidden: false },
      ifMatch: '"3"',
    }),
  );
});

it("says so when someone else changed the review", async () => {
  const user = userEvent.setup();
  stale = true;
  show();
  const list = await listed();
  await user.click(
    await list.findByRole("switch", {
      name: "Hannah W.’s review is on the site",
    }),
  );
  expect(
    await screen.findByText(/Someone else changed this review just now/),
  ).toBeVisible();
});

it("removes a review after asking", async () => {
  const user = userEvent.setup();
  show();
  const list = await listed();
  await user.click(
    await list.findByRole("button", { name: "Remove Carol D.’s review" }),
  );
  const dialog = await screen.findByRole("dialog", {
    name: "Remove Carol D.’s review?",
  });
  expect(
    within(dialog).getByText(/cannot be brought back.+hide it instead/),
  ).toBeVisible();
  expect(calls).toEqual([]);
  await user.click(
    within(dialog).getByRole("button", { name: "Remove review" }),
  );
  await waitFor(() => expect(list.queryByText("Carol D.")).toBeNull());
  expect(calls[0]?.what).toBe("remove r2");
});

it("adds a review with the guest's words, after checking the form", async () => {
  const user = userEvent.setup();
  show();
  // The form is for one location, so it waits for the location.
  await (await listed()).findByText("Hannah W.");
  const form = within(
    await screen.findByRole("region", { name: "Add a review" }),
  );
  expect(
    form.getByText(
      /Use their words exactly: do not shorten, correct or improve them/,
    ),
  ).toBeVisible();
  await waitFor(() =>
    expect(form.getByRole("button", { name: "Add review" })).toBeEnabled(),
  );
  await user.click(form.getByRole("button", { name: "Add review" }));
  expect(
    form.getByText("Give the reviewer’s name as it was posted."),
  ).toBeVisible();
  expect(
    form.getByText("Choose the stars they gave, from 1 to 5."),
  ).toBeVisible();
  expect(form.getByText("Paste what they wrote.")).toBeVisible();
  expect(calls).toEqual([]);

  await user.type(form.getByLabelText("Reviewer’s name"), "Meera J.");
  await user.click(form.getByRole("radio", { name: /^4\s*stars$/ }));
  await user.type(
    form.getByLabelText("What they wrote"),
    "Thali for two fed three of us.",
  );
  expect(form.getByText("30 of 5,000 characters")).toBeVisible();
  await user.clear(form.getByLabelText("Date posted"));
  await user.type(form.getByLabelText("Date posted"), "2026-12-01");
  await user.click(form.getByRole("radio", { name: "Yelp" }));
  await user.click(form.getByRole("button", { name: "Add review" }));
  expect(
    await form.findByText("Meera J.’s review is added and is on the site."),
  ).toBeVisible();
  expect(calls).toEqual([
    {
      what: "add loc",
      ifMatch: null,
      body: {
        reviewerName: "Meera J.",
        rating: 4,
        body: "Thali for two fed three of us.",
        reviewedAt: "2026-12-01T18:00:00.000Z",
        source: "YELP",
      },
    },
  ]);
  // The form is empty for the next one, and the list has the new review.
  expect(form.getByLabelText("Reviewer’s name")).toHaveValue("");
  expect(await (await listed()).findByText("Meera J.")).toBeVisible();
});

it("adds a review hidden when it is not to be shown straight away", async () => {
  const user = userEvent.setup();
  show();
  // The form is for one location, so it waits for the location.
  await (await listed()).findByText("Hannah W.");
  const form = within(
    await screen.findByRole("region", { name: "Add a review" }),
  );
  await waitFor(() =>
    expect(form.getByRole("button", { name: "Add review" })).toBeEnabled(),
  );
  await user.type(form.getByLabelText("Reviewer’s name"), "Luis M.");
  await user.click(form.getByRole("radio", { name: /^5\s*stars$/ }));
  await user.type(form.getByLabelText("What they wrote"), "Still hot.");
  await user.click(
    form.getByRole("checkbox", { name: "Show it on the site straight away" }),
  );
  await user.click(form.getByRole("button", { name: "Add review" }));
  expect(
    await form.findByText(/Luis M.’s review is added and hidden/),
  ).toBeVisible();
  expect(calls.map(({ what }) => what)).toEqual(["add loc", "change new"]);
  expect(calls[1]).toMatchObject({ body: { hidden: true }, ifMatch: '"0"' });
});

it("lists only what is on the site when asked, and changes location", async () => {
  const user = userEvent.setup();
  places.push({ id: "loc2", name: "Riverside", timeZone: "America/Chicago" });
  address.search = "view=site&location=loc";
  show();
  const list = await listed();
  await list.findByText("Hannah W.");
  expect(list.queryByText("Carol D.")).toBeNull();
  await user.click(list.getByRole("button", { name: "All" }));
  expect(push).toHaveBeenCalledWith("/admin/reviews?location=loc");
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Location" }),
    "Riverside",
  );
  expect(push).toHaveBeenLastCalledWith(
    "/admin/reviews?view=site&location=loc2",
  );
});
