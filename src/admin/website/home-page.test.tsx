import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SiteContent } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { keyPause } from "../menu/use-reorder";
import { HomePage } from "./home-page";
import { DesignRequests } from "./website-extras";

const published: SiteContent = {
  top: { heading: "Folded by hand", imageUrls: [] },
  sections: [
    {
      type: "FEATURED_DISHES",
      enabled: true,
      heading: "Most ordered",
      items: [{ menuItemId: "00000000-0000-4000-8000-000000000001" }],
    },
    { type: "STORY", enabled: true, heading: "How it started" },
    { type: "REWARDS", enabled: false },
    { type: "CATERING", enabled: true },
  ],
};
let version: number;
let draft: SiteContent | undefined;
let sent: { path: string; match: string | null; body: unknown }[];
let refuseOnce: boolean;
const blockId = "00000000-0000-4000-8000-0000000000b1";
let withBlock: boolean;
/** The page with a block of HTML an operator placed after the story. */
const blocked = (content: SiteContent): SiteContent =>
  withBlock && !content.sections?.some((one) => one.type === "HTML_BLOCK")
    ? {
        ...content,
        sections: [
          ...(content.sections ?? []).slice(0, 2),
          { type: "HTML_BLOCK", enabled: true, blockId },
          ...(content.sections ?? []).slice(2),
        ],
      }
    : content;
const managed = () =>
  HttpResponse.json(
    {
      draft: blocked(draft ?? published),
      published: blocked(published),
      htmlBlocks: withBlock
        ? [
            {
              id: blockId,
              name: "Holiday hours banner",
              html: "<p>Closed Jan 1</p>",
              width: "COLUMN",
            },
          ]
        : [],
      publishedAt: "2026-12-24T15:00:00Z",
      unpublishedChanges: draft !== undefined,
      lastChange: { at: "2026-12-02T15:00:00Z", byOperator: true },
    },
    { headers: { ETag: `"${version}"` } },
  );
const problem = (status: number, code: string) =>
  HttpResponse.json(
    { status, code, title: code },
    { status, headers: { "content-type": "application/problem+json" } },
  );

beforeEach(() => {
  version = 4;
  draft = undefined;
  sent = [];
  refuseOnce = false;
  withBlock = false;
  server.use(
    http.get("*/api/v1/admin/site-design", managed),
    http.put("*/api/v1/admin/site-design/draft", async ({ request }) => {
      const body = await request.json();
      sent.push({
        path: "draft",
        match: request.headers.get("if-match"),
        body,
      });
      if (refuseOnce) {
        refuseOnce = false;
        // The operator changed the look: every version read before is old.
        version += 1;
        return problem(412, "PRECONDITION_FAILED");
      }
      draft = body as SiteContent;
      version += 1;
      return managed();
    }),
    http.post("*/api/v1/admin/site-design/publish", ({ request }) => {
      sent.push({
        path: "publish",
        match: request.headers.get("if-match"),
        body: undefined,
      });
      draft = undefined;
      version += 1;
      return managed();
    }),
    http.post("*/api/v1/admin/site-design/preview-links", () =>
      HttpResponse.json(
        { token: "a-private-preview-token", expiresAt: "2026-12-26T20:00:00Z" },
        { status: 201 },
      ),
    ),
  );
});

const show = (owner = true) =>
  render(
    <Providers>
      <HomePage
        owner={owner}
        uploadOrigin="https://photos.example"
        dishes={[
          { id: "00000000-0000-4000-8000-000000000001", name: "Chicken momo" },
        ]}
        timeZone="America/Chicago"
      />
    </Providers>,
  );
const names = () =>
  within(screen.getByRole("list", { name: "Home page sections" }))
    .getAllByRole("listitem")
    .map((row) => row.querySelector("p")?.firstChild?.textContent?.trim());

describe("the home page's sections", () => {
  it("lists them in order, each on or off, and says what is published", async () => {
    show();
    await screen.findByRole("switch", {
      name: "Show Our story on the home page",
    });
    expect(names()).toEqual([
      "Top of the page",
      "Featured dishes",
      "Our story",
      "Rewards and app",
      "Catering",
    ]);
    expect(
      screen.getByRole("switch", {
        name: "Show Rewards and app on the home page",
      }),
    ).toHaveAttribute("aria-checked", "false");
    expect(
      screen.getByText(/Published December 24, 2026\./),
    ).toBeInTheDocument();
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.getByText("Not shown on the site yet")).toBeInTheDocument();
    // Nothing to save or publish yet.
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Publish changes" }),
    ).toBeDisabled();
  });

  it("moves a section with the arrow keys on its handle", async () => {
    show();
    const handle = await screen.findByRole("button", {
      name: "Move Our story",
    });
    vi.useFakeTimers();
    try {
      fireEvent.keyDown(handle, { key: "ArrowUp" });
      expect(names().slice(1, 3)).toEqual(["Our story", "Featured dishes"]);
      expect(screen.getByRole("status")).toHaveTextContent(
        "Our story moved to 1 of 4.",
      );
      await vi.advanceTimersByTimeAsync(keyPause + 50);
    } finally {
      vi.useRealTimers();
    }
    expect(await screen.findByText("Not saved")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(
      (sent[0].body as SiteContent).sections?.map((one) => one.type),
    ).toEqual(["STORY", "FEATURED_DISHES", "REWARDS", "CATERING"]);
  });

  it("saves a switched-off section and a changed heading as a draft, with the version read", async () => {
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("switch", {
        name: "Show Our story on the home page",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Edit Our story" }));
    const heading = screen.getByLabelText("Heading");
    await user.clear(heading);
    await user.type(heading, "Thirty years of momo");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(
      await screen.findByText(
        "Saved as a draft. Guests do not see it until you publish it.",
      ),
    ).toBeInTheDocument();
    expect(sent).toEqual([
      {
        path: "draft",
        match: '"4"',
        body: {
          top: { heading: "Folded by hand", imageUrls: [] },
          sections: [
            published.sections?.[0],
            {
              type: "STORY",
              enabled: false,
              heading: "Thirty years of momo",
              items: [],
            },
            { type: "REWARDS", enabled: false, items: [] },
            { type: "CATERING", enabled: true, items: [] },
          ],
        },
      },
    ]);
    expect(screen.getByText("Draft not published")).toBeInTheDocument();
    expect(
      screen.getByText(/Only your team and\s+\w+ see it/),
    ).toBeInTheDocument();
  });

  it("publishes: an unsaved change is saved first", async () => {
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("switch", {
        name: "Show Catering on the home page",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Publish changes" }));
    expect(
      await screen.findByText("Published. Guests see the new home page now."),
    ).toBeInTheDocument();
    expect(sent.map((one) => [one.path, one.match])).toEqual([
      ["draft", '"4"'],
      ["publish", '"5"'],
    ]);
  });

  it("keeps what was typed when the design changed meanwhile, and saves on the next try", async () => {
    refuseOnce = true;
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("button", { name: "Edit Our story" }),
    );
    await user.type(screen.getByLabelText("Heading"), "!");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(
      await screen.findByText("The design was changed while you worked"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Heading")).toHaveValue("How it started!");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText(/Saved as a draft/)).toBeInTheDocument();
    expect(sent.map((one) => one.match)).toEqual(['"4"', '"5"']);
  });

  it("does not send a field the site could not take", async () => {
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("button", { name: "Edit Featured dishes" }),
    );
    expect(screen.getByLabelText("Dish")).toHaveValue(
      "00000000-0000-4000-8000-000000000001",
    );
    await user.type(screen.getByLabelText("Link"), "elsewhere.example");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(
      screen.getByText(
        "Some fields cannot be saved as they are. They are marked below.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Link")).toBeInvalid();
    expect(screen.getByText("Needs a look")).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it("adds a section and removes one", async () => {
    const user = userEvent.setup();
    show();
    await user.selectOptions(
      await screen.findByLabelText("Add a section"),
      "GALLERY",
    );
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(names().at(-1)).toBe("Photo gallery");
    await user.click(
      screen.getByRole("button", {
        name: "Remove Photo gallery from the page",
      }),
    );
    expect(names()).toHaveLength(5);
  });

  it("holds an operator's HTML block: the owner moves or hides it, and cannot edit, remove or add one", async () => {
    withBlock = true;
    const user = userEvent.setup();
    show();
    const hide = await screen.findByRole("switch", {
      name: "Show Holiday hours banner on the home page",
    });
    expect(names()).toEqual([
      "Top of the page",
      "Featured dishes",
      "Our story",
      "Holiday hours banner",
      "Rewards and app",
      "Catering",
    ]);
    const row = hide.closest("li") as HTMLElement;
    expect(within(row).getByText("Added by Coneeko")).toBeInTheDocument();
    expect(
      within(row).getByText(
        /You can move it or hide it\. To change what it says, ask Coneeko\./,
      ),
    ).toBeInTheDocument();
    // Its HTML is never put on this screen, and nothing opens it.
    expect(screen.queryByText("Closed Jan 1")).not.toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: /Edit/ })).toBeNull();
    expect(within(row).queryByRole("button", { name: /Remove/ })).toBeNull();
    expect(
      within(screen.getByLabelText("Add a section")).queryByRole("option", {
        name: "HTML block",
      }),
    ).toBeNull();

    // Moved up one place and hidden, it is saved as the same block.
    const handle = within(row).getByRole("button", {
      name: "Move Holiday hours banner",
    });
    vi.useFakeTimers();
    try {
      fireEvent.keyDown(handle, { key: "ArrowUp" });
      expect(screen.getByRole("status")).toHaveTextContent(
        "Holiday hours banner moved to 2 of 5.",
      );
      await vi.advanceTimersByTimeAsync(keyPause + 50);
    } finally {
      vi.useRealTimers();
    }
    await user.click(
      screen.getByRole("switch", {
        name: "Show Holiday hours banner on the home page",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    const body = sent[0].body as SiteContent;
    expect(body.sections?.map((one) => one.type)).toEqual([
      "FEATURED_DISHES",
      "HTML_BLOCK",
      "STORY",
      "REWARDS",
      "CATERING",
    ]);
    expect(body.sections?.[1]).toEqual({
      type: "HTML_BLOCK",
      enabled: false,
      blockId,
      items: [],
    });
  });

  it("shows a manager the block, with nothing to change", async () => {
    withBlock = true;
    show(false);
    const hide = await screen.findByRole("switch", {
      name: "Show Holiday hours banner on the home page",
    });
    expect(hide).toBeDisabled();
    const row = hide.closest("li") as HTMLElement;
    expect(within(row).getByText("Added by Coneeko")).toBeInTheDocument();
    expect(within(row).queryByText(/You can move it/)).toBeNull();
    expect(within(row).queryByRole("button", { name: /Move/ })).toBeNull();
  });

  it("makes a private preview link", async () => {
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("button", { name: "Preview the draft" }),
    );
    const link = await screen.findByRole("link", { name: /Open the preview/ });
    expect(link).toHaveAttribute("href", "/preview/a-private-preview-token");
    expect(link).toHaveAttribute("target", "_blank");
    expect(
      screen.getByText(/private and works for an hour/),
    ).toBeInTheDocument();
  });

  it("lets a manager read and preview, and change nothing", async () => {
    show(false);
    expect(
      await screen.findByText("Only an owner changes the home page"),
    ).toBeInTheDocument();
    expect(names()).toHaveLength(5);
    expect(
      screen.getByRole("switch", { name: "Show Our story on the home page" }),
    ).toBeDisabled();
    for (const name of [
      /^Edit/,
      /^Move/,
      "Save draft",
      "Publish changes",
      "Add",
    ])
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Preview the draft" }),
    ).toBeEnabled();
  });
});

describe("asking for a design change", () => {
  beforeEach(() => {
    let requests = [
      {
        id: "r1",
        note: "A darker header.",
        status: "DONE",
        sentAt: "2026-11-28T16:00:00Z",
        sentBy: "Pemba",
        doneAt: "2026-12-02T15:00:00Z",
      },
    ];
    server.use(
      http.get("*/api/v1/admin/design-requests", ({ request }) => {
        // As the real backend: it sorts by `createdAt`, and refuses the name
        // the answer uses.
        if (/sentAt/.test(new URL(request.url).search))
          return problem(400, "MALFORMED_REQUEST");
        return HttpResponse.json({
          content: requests,
          page: {
            size: 20,
            number: 0,
            totalElements: requests.length,
            totalPages: 1,
          },
        });
      }),
      http.post("*/api/v1/admin/design-requests", async ({ request }) => {
        const { note } = (await request.json()) as { note: string };
        if (note === "too many")
          return problem(409, "DESIGN_REQUEST_LIMIT_REACHED");
        requests = [
          {
            id: "r2",
            note,
            status: "OPEN",
            sentAt: "2026-12-26T16:00:00Z",
            sentBy: "Pemba",
            doneAt: "",
          },
          ...requests,
        ];
        return HttpResponse.json(requests[0], { status: 201 });
      }),
    );
  });
  const showRequests = () =>
    render(
      <Providers>
        <DesignRequests timeZone="America/Chicago" />
      </Providers>,
    );

  it("says that a person reads it, and shows whether it is done", async () => {
    const user = userEvent.setup();
    showRequests();
    const list = await screen.findByRole("list", {
      name: "Design changes you asked for",
    });
    expect(list).toHaveTextContent("A darker header.");
    expect(list).toHaveTextContent("Done");
    expect(list).toHaveTextContent("done Dec 2, 2026");
    expect(
      screen.getByText(/A person at \w+\s+reads it and makes the change/),
    ).toBeInTheDocument();
    await user.type(
      screen.getByLabelText("What would you like changed?"),
      "Our new logo colours.",
    );
    await user.click(screen.getByRole("button", { name: /^Send to/ }));
    expect(await screen.findByText(/^Sent to/)).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(within(list).getAllByRole("listitem")).toHaveLength(2),
    );
    expect(within(list).getAllByRole("listitem")[0]).toHaveTextContent(
      /Waiting.*a person at \w+ reads it/,
    );
    expect(screen.getByLabelText("What would you like changed?")).toHaveValue(
      "",
    );
  });

  it("sends nothing without words, and says when too many are open", async () => {
    const user = userEvent.setup();
    showRequests();
    await user.click(await screen.findByRole("button", { name: /^Send to/ }));
    expect(
      screen.getByText("Write what you would like changed."),
    ).toBeInTheDocument();
    await user.type(
      screen.getByLabelText("What would you like changed?"),
      "too many",
    );
    await user.click(screen.getByRole("button", { name: /^Send to/ }));
    expect(
      await screen.findByText("Your request was not sent"),
    ).toBeInTheDocument();
    expect(screen.getByText(/as many open requests/)).toBeInTheDocument();
  });
});
