import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AnnouncementResponse,
  ProfileResponse,
} from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import type { Palette } from "@/storefront/theme/schema";
import { AnnouncementEditor } from "./announcement-editor";
import { forgetTags } from "./announcement-version";
import { Website } from "./website";

const address = { search: "location=loc-maple" };
const router = { push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/website",
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => router,
}));
const signedIn = {
  status: "signedIn",
  profile: { id: "o", roles: ["OWNER"] } as ProfileResponse,
};
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => signedIn,
}));

const palette = {
  bg: "#FFFFFF",
  alt: "#F6F1EA",
  card: "#FFFFFF",
  ink: "#1C1917",
  mut: "#57534E",
  pri: "#B3261E",
  on: "#FFFFFF",
} as Palette;

type Sent = {
  method: string;
  path: string;
  match: string | null;
  body: unknown;
};
let sent: Sent[];
let rows: AnnouncementResponse[];
let brandVersion: number;
const note = async (request: Request) => {
  const entry = {
    method: request.method,
    path: new URL(request.url).pathname.replace("/api/v1", ""),
    match: request.headers.get("if-match"),
    body: request.method === "DELETE" ? undefined : await request.json(),
  };
  sent.push(entry);
  return entry;
};
const offer: AnnouncementResponse = {
  id: "a1",
  type: "OFFER",
  title: "Momo Monday",
  body: "Two plates for $18.",
  placement: "HOME_PAGE",
  frequency: "ONCE_PER_VISIT",
  priority: 10,
  daysOfWeek: ["MONDAY"],
  promoCode: "MOMO18",
  published: true,
};

beforeEach(() => {
  signedIn.profile = { id: "o", roles: ["OWNER"] } as ProfileResponse;
  address.search = "location=loc-maple";
  router.push.mockClear();
  router.replace.mockClear();
  forgetTags();
  sent = [];
  brandVersion = 3;
  rows = [
    offer,
    {
      id: "a2",
      type: "ALERT",
      title: "Closing early",
      body: "At 4 PM.",
      startsAt: "2026-12-23T06:00:00Z",
      endsAt: "2026-12-25T05:59:00Z",
      published: true,
    },
    {
      id: "a3",
      type: "BAR",
      title: "Free delivery",
      body: "This weekend.",
      published: false,
    },
  ];
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [
          {
            id: "loc-maple",
            name: "Maple Avenue",
            timeZone: "America/Chicago",
          },
        ],
      }),
    ),
    http.get("*/api/v1/admin/branding", () =>
      HttpResponse.json(
        { brandColor: "#C2380F", privacyUrl: "https://namche.example/privacy" },
        { headers: { ETag: `"${brandVersion}"` } },
      ),
    ),
    http.put("*/api/v1/admin/branding", async ({ request }) => {
      const { body } = await note(request);
      brandVersion += 1;
      return HttpResponse.json(body as object, {
        headers: { ETag: `"${brandVersion}"` },
      });
    }),
    http.get("*/api/v1/admin/locations/:id/announcements", () =>
      HttpResponse.json(rows),
    ),
    http.post(
      "*/api/v1/admin/locations/:id/announcements",
      async ({ request }) => {
        const { body } = await note(request);
        const made = { ...(body as object), id: "new-1" };
        rows = [...rows, made];
        return HttpResponse.json(made, {
          status: 201,
          headers: { ETag: '"0"' },
        });
      },
    ),
    http.put(
      "*/api/v1/admin/locations/:id/announcements/:one",
      async ({ request, params }) => {
        const { body } = await note(request);
        const changed = { ...(body as object), id: String(params.one) };
        rows = rows.map((row) => (row.id === params.one ? changed : row));
        return HttpResponse.json(changed, { headers: { ETag: '"7"' } });
      },
    ),
    http.delete(
      "*/api/v1/admin/locations/:id/announcements/:one",
      async ({ request, params }) => {
        await note(request);
        rows = rows.filter((row) => row.id !== params.one);
        return new HttpResponse(null, { status: 204 });
      },
    ),
  );
});

const showSite = () =>
  render(
    <Providers>
      <Website palette={palette} uploadOrigin="https://photos.example" />
    </Providers>,
  );
const showEditor = (announcementId?: string) =>
  render(
    <Providers>
      <AnnouncementEditor
        announcementId={announcementId}
        uploadOrigin="https://photos.example"
      />
    </Providers>,
  );
const manager = () => {
  signedIn.profile = {
    id: "m",
    roles: ["MANAGER"],
    managedLocationIds: ["loc-maple"],
  } as ProfileResponse;
};

describe("the brand", () => {
  it("has no theme or layout controls, and no accent colour", async () => {
    showSite();
    const brand = await screen.findByRole("region", { name: "Brand" });
    await within(brand).findByLabelText("Main colour");
    expect(screen.queryByText(/accent/i)).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText(/theme|layout|font/i),
    ).not.toBeInTheDocument();
  });

  it("shows the colour's contrast on a button before saving", async () => {
    const user = userEvent.setup();
    showSite();
    const colour = await screen.findByLabelText("Main colour");
    const button = screen.getByRole("region", {
      name: "The colour on a button",
    });
    expect(colour).toHaveValue("#C2380F");
    expect(button).toHaveTextContent(
      /Contrast \d+\.\d to 1: the button’s words are easy to read\./,
    );
    expect(within(button).getByText("Order now")).toHaveStyle({
      background: "#C2380F",
    });
    await user.clear(colour);
    await user.type(colour, "#FFE08A");
    expect(button).toHaveTextContent(
      /#FFE08A is too faint next to your site’s background, so the\s+site shows it as #[0-9A-F]{6}\./,
    );
    expect(sent).toEqual([]);
  });

  it("saves the colour and the links with the version it read", async () => {
    const user = userEvent.setup();
    showSite();
    const colour = await screen.findByLabelText("Main colour");
    await user.clear(colour);
    await user.type(colour, "1b64be");
    await user.type(
      screen.getByLabelText("Terms page"),
      "https://namche.example/terms",
    );
    await user.click(screen.getByRole("button", { name: "Save brand" }));
    expect(
      await screen.findByText("Saved. Your site shows it now."),
    ).toBeInTheDocument();
    expect(sent).toEqual([
      {
        method: "PUT",
        path: "/admin/branding",
        match: '"3"',
        body: {
          brandColor: "#1B64BE",
          termsUrl: "https://namche.example/terms",
          privacyUrl: "https://namche.example/privacy",
        },
      },
    ]);
  });

  it("does not save a colour or a link that is not one", async () => {
    const user = userEvent.setup();
    showSite();
    const colour = await screen.findByLabelText("Main colour");
    await user.clear(colour);
    await user.type(colour, "blue");
    await user.type(screen.getByLabelText("Terms page"), "namche.example");
    await user.click(screen.getByRole("button", { name: "Save brand" }));
    expect(screen.getByText(/Use a colour like #B3261E/)).toBeInTheDocument();
    expect(
      screen.getByText("Use a full address that starts with https://"),
    ).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it("says so when someone else changed the brand first", async () => {
    server.use(
      http.put("*/api/v1/admin/branding", () =>
        HttpResponse.json(
          { status: 412, code: "PRECONDITION_FAILED", title: "x" },
          {
            status: 412,
            headers: { "content-type": "application/problem+json" },
          },
        ),
      ),
    );
    const user = userEvent.setup();
    showSite();
    await screen.findByLabelText("Main colour");
    await user.click(screen.getByRole("button", { name: "Save brand" }));
    expect(
      await screen.findByText("Someone else changed this"),
    ).toBeInTheDocument();
  });

  it("refuses an SVG logo with the reason", async () => {
    const user = userEvent.setup({ applyAccept: false });
    showSite();
    await user.upload(
      await screen.findByLabelText("Logo file"),
      new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" }),
    );
    expect(
      await screen.findByText(
        "An SVG logo is not taken. Save it as a PNG or WebP and upload that.",
      ),
    ).toBeInTheDocument();
  });

  it("is read by a manager and changed only by an owner", async () => {
    manager();
    showSite();
    expect(await screen.findByLabelText("Main colour")).toBeDisabled();
    expect(screen.getByLabelText("Terms page")).toBeDisabled();
    expect(
      screen.getByText("Only an owner changes the brand"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Save brand" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Logo file")).not.toBeInTheDocument();
    // Announcements are a manager's too.
    expect(
      await screen.findByRole("link", { name: "New message" }),
    ).toBeInTheDocument();
  });
});

describe("a location's announcements", () => {
  it("lists each with its type, where it shows and when", async () => {
    showSite();
    const table = await screen.findByRole("table", { name: "Announcements" });
    const row = (name: RegExp) => within(table).getByRole("row", { name });
    expect(
      await within(table).findByRole("link", { name: "Momo Monday" }),
    ).toHaveAttribute(
      "href",
      "/admin/website/announcements/a1?location=loc-maple",
    );
    expect(row(/Momo Monday/)).toHaveTextContent("Offer pop-up");
    expect(row(/Momo Monday/)).toHaveTextContent("Once per visit, home page");
    expect(row(/Momo Monday/)).toHaveTextContent("Every Monday");
    expect(row(/Closing early/)).toHaveTextContent("Alert pop-up");
    expect(row(/Closing early/)).toHaveTextContent("Dec 23 to Dec 24");
    expect(row(/Closing early/)).toHaveTextContent("Ended");
    expect(row(/Free delivery/)).toHaveTextContent("Announcement bar");
    expect(row(/Free delivery/)).toHaveTextContent("Always, every page");
    expect(row(/Free delivery/)).toHaveTextContent("Draft");
    expect(screen.getByText("3 of 20 announcements used.")).toBeInTheDocument();
  });

  it("switches one off without changing anything else", async () => {
    const user = userEvent.setup();
    showSite();
    await user.click(
      await screen.findByRole("switch", {
        name: "Show “Momo Monday” on the site",
      }),
    );
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      method: "PUT",
      path: "/admin/locations/loc-maple/announcements/a1",
      // The list has no versions: see announcement-version.ts.
      match: "*",
      body: { title: "Momo Monday", promoCode: "MOMO18", published: false },
    });
    await vi.waitFor(() =>
      expect(
        screen.getByRole("switch", { name: "Show “Momo Monday” on the site" }),
      ).toHaveAttribute("aria-checked", "false"),
    );
  });

  it("says when the location is full, and offers no new message", async () => {
    rows = Array.from({ length: 20 }, (_, index) => ({
      ...offer,
      id: `a${index}`,
      title: `Note ${index}`,
    }));
    showSite();
    expect(
      await screen.findByText("20 of 20: this location is full"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "New message" }),
    ).not.toBeInTheDocument();
  });
});

describe("the announcement editor", () => {
  it("starts each type from what the backend uses for it", async () => {
    const user = userEvent.setup();
    showEditor();
    expect(await screen.findByLabelText("Shown on")).toHaveValue("HOME_PAGE");
    expect(screen.getByLabelText("How often a guest sees it")).toHaveValue(
      "ONCE_PER_VISIT",
    );
    expect(screen.getByLabelText("Promo code")).toBeInTheDocument();
    expect(screen.getByLabelText("Picture file")).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Alert pop-up" }));
    expect(screen.getByLabelText("Shown on")).toHaveValue("EVERY_PAGE");
    expect(screen.getByLabelText("How often a guest sees it")).toHaveValue(
      "ONCE_PER_VISIT",
    );
    expect(screen.queryByLabelText("Promo code")).not.toBeInTheDocument();
    expect(
      screen.getByText("Only an offer pop-up can show a promo code."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Announcement bar" }));
    expect(screen.getByLabelText("Shown on")).toHaveValue("EVERY_PAGE");
    expect(screen.getByLabelText("How often a guest sees it")).toHaveValue(
      "ALWAYS",
    );
    // A bar shows no picture.
    expect(screen.queryByLabelText("Picture file")).not.toBeInTheDocument();
  });

  it("saves a new one as a draft, with its dates in the location's time", async () => {
    manager();
    const user = userEvent.setup();
    showEditor();
    await user.type(await screen.findByLabelText("Title"), "Closing early");
    await user.type(screen.getByLabelText("Words"), "At 4 PM.");
    await user.click(screen.getByRole("radio", { name: "Alert pop-up" }));
    await user.type(screen.getByLabelText("Start date"), "2026-12-23");
    await user.type(screen.getByLabelText("End date"), "2026-12-24");
    await user.type(screen.getByLabelText("End time"), "16:00");
    await user.click(screen.getByRole("checkbox", { name: "Thursday" }));
    await user.click(screen.getByRole("button", { name: "Save as a draft" }));
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      method: "POST",
      path: "/admin/locations/loc-maple/announcements",
      body: {
        type: "ALERT",
        title: "Closing early",
        body: "At 4 PM.",
        placement: "EVERY_PAGE",
        frequency: "ONCE_PER_VISIT",
        priority: 0,
        startsAt: "2026-12-23T06:00:00.000Z",
        endsAt: "2026-12-24T22:00:00.000Z",
        daysOfWeek: ["THURSDAY"],
        published: false,
      },
    });
    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(
        "/admin/website/announcements/new-1?location=loc-maple",
      ),
    );
  });

  it("does not save dates that end before they start", async () => {
    const user = userEvent.setup();
    showEditor();
    await user.type(await screen.findByLabelText("Title"), "Closing early");
    await user.type(screen.getByLabelText("Words"), "At 4 PM.");
    await user.type(screen.getByLabelText("Start date"), "2026-12-24");
    await user.type(screen.getByLabelText("End date"), "2026-12-23");
    await user.click(screen.getByRole("button", { name: "Save as a draft" }));
    expect(
      screen.getByText("It has to end after it starts."),
    ).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it("changes a saved one, then knows its version for the next save", async () => {
    const user = userEvent.setup();
    showEditor("a1");
    const title = await screen.findByLabelText("Title");
    expect(title).toHaveValue("Momo Monday");
    expect(screen.getByLabelText("Promo code")).toHaveValue("MOMO18");
    expect(screen.getByRole("checkbox", { name: "Monday" })).toBeChecked();
    await user.type(title, "!");
    await user.click(screen.getByRole("button", { name: "Save and show" }));
    expect(
      await screen.findByText(
        "Saved. Guests see it when its days and dates say so.",
      ),
    ).toBeInTheDocument();
    await user.type(title, "!");
    await user.click(screen.getByRole("button", { name: "Save and show" }));
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(
      sent.map((one) => [one.match, (one.body as { title: string }).title]),
    ).toEqual([
      ["*", "Momo Monday!"],
      ['"7"', "Momo Monday!!"],
    ]);
  });

  it("does not save over a change someone else made meanwhile", async () => {
    const user = userEvent.setup();
    showEditor("a1");
    const title = await screen.findByLabelText("Title");
    rows = rows.map((row) =>
      row.id === "a1" ? { ...row, body: "Three plates." } : row,
    );
    await user.type(title, "!");
    await user.click(screen.getByRole("button", { name: "Save and show" }));
    expect(
      await screen.findByText("Someone else changed this"),
    ).toBeInTheDocument();
    expect(sent).toEqual([]);
    expect(title).toHaveValue("Momo Monday!");
  });

  it("removes one after asking", async () => {
    const user = userEvent.setup();
    showEditor("a1");
    await user.click(
      await screen.findByRole("button", { name: "Remove this announcement" }),
    );
    await user.click(
      await screen.findByRole("button", {
        name: "Remove announcement",
        hidden: true,
      }),
    );
    await vi.waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(
        "/admin/website?location=loc-maple",
      ),
    );
    expect(sent[0]).toMatchObject({ method: "DELETE", match: "*" });
  });

  it("says when the announcement is not there", async () => {
    showEditor("gone");
    expect(
      await screen.findByText("This announcement is not there"),
    ).toBeInTheDocument();
  });

  it("takes no new one at a full location", async () => {
    rows = Array.from({ length: 20 }, (_, index) => ({
      ...offer,
      id: `a${index}`,
    }));
    showEditor();
    expect(
      await screen.findByText("This location is full"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Save as a draft" }),
    ).toBeDisabled();
  });
});
