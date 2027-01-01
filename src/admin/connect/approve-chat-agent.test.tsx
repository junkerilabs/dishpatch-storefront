import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProfileResponse } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { ApproveChatAgent } from "./approve-chat-agent";

const signedIn = { status: "signedIn", profile: {} as ProfileResponse };
const signOut = vi.fn();
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => signedIn,
  signOut: () => signOut(),
}));

const refuse = (status: number, code: string) =>
  HttpResponse.json(
    { code, status, title: code },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );
const as = (role: string) => {
  signedIn.profile = {
    id: role,
    name: `Pat ${role.toLowerCase()}`,
    roles: [role],
    managedLocationIds: role === "MANAGER" ? ["loc-maple"] : [],
  } as ProfileResponse;
};
/** With an escape and a repeated name, which reading it would change. */
const query = "?response_type=code&client_id=abc&state=a%2Fb+c&x=1&x=2";
const goTo = vi.fn();
let sent: { what: string; query: string }[];
let review: () => Response;

beforeEach(() => {
  as("OWNER");
  signOut.mockReset();
  goTo.mockReset();
  vi.stubGlobal("location", {
    ...window.location,
    href: `http://demo.localhost:3000/admin/connect${query}`,
    origin: window.location.origin,
    search: query,
    assign: goTo,
  });
  sent = [];
  review = () =>
    HttpResponse.json({ programName: "ChatGPT", returnsTo: "chatgpt.com" });
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [
          { id: "loc-maple", name: "Maple Avenue" },
          { id: "loc-east", name: "Eastgate" },
        ],
      }),
    ),
    http.post(
      "*/api/v1/admin/program-requests/:what",
      async ({ params, request }) => {
        const body = (await request.json()) as { query: string };
        sent.push({ what: String(params.what), query: body.query });
        return params.what === "review"
          ? review()
          : HttpResponse.json({
              redirectTo: `https://chatgpt.com/back?answer=${params.what}`,
            });
      },
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());

const open = () =>
  render(
    <Providers>
      <ApproveChatAgent restaurant="Demo Diner" />
    </Providers>,
  );

describe("the question", () => {
  it("names the chat app beside the website it goes back to", async () => {
    open();
    expect(
      await screen.findByRole("heading", {
        name: "Let ChatGPT read Demo Diner?",
      }),
    ).toBeVisible();
    expect(screen.getByText("chatgpt.com")).toBeVisible();
    expect(screen.getByText(/Any app can call itself ChatGPT/)).toBeVisible();
    expect(screen.getByText("Change, add or delete anything")).toBeVisible();
    expect(await screen.findByText(/all of them/)).toBeVisible();
    // The request goes to the backend exactly as it came.
    expect(sent).toEqual([{ what: "review", query }]);
  });

  it.each(["localhost", "127.0.0.1", "[::1]"])(
    "calls %s an app on this computer",
    async (returnsTo) => {
      review = () => HttpResponse.json({ programName: "My app", returnsTo });
      open();
      expect(await screen.findByText("an app on this computer")).toBeVisible();
    },
  );

  it("names a manager's own locations, and not what only owners see", async () => {
    as("MANAGER");
    open();
    expect(await screen.findByText(/Maple Avenue/)).toBeVisible();
    expect(screen.queryByText(/Eastgate/)).toBeNull();
    expect(screen.queryByText(/Payouts/)).toBeNull();
  });
});

describe("the answer", () => {
  it.each([
    ["Allow", "approval"],
    ["Don’t allow", "refusal"],
  ])("%s takes the person back to the chat app", async (button, what) => {
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole("button", { name: button }));
    await waitFor(() =>
      expect(goTo).toHaveBeenCalledExactlyOnceWith(
        `https://chatgpt.com/back?answer=${what}`,
      ),
    );
    expect(sent.at(-1)).toEqual({ what, query });
  });

  it("is given once, however often the button is pressed", async () => {
    const user = userEvent.setup();
    open();
    await user.dblClick(await screen.findByRole("button", { name: "Allow" }));
    await waitFor(() => expect(goTo).toHaveBeenCalled());
    expect(sent.filter(({ what }) => what === "approval")).toHaveLength(1);
  });

  it("can be given again after a fault", async () => {
    server.use(
      http.post(
        "*/api/v1/admin/program-requests/approval",
        () => refuse(500, "INTERNAL_ERROR"),
        { once: true },
      ),
    );
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole("button", { name: "Allow" }));
    expect(await screen.findByText("That did not work")).toBeVisible();
    expect(goTo).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Allow" }));
    await waitFor(() => expect(goTo).toHaveBeenCalled());
  });
});

describe("when there is nothing to allow", () => {
  it.each([
    [409, "PROGRAM_ACCESS_OFF", "Chat agents are off at Demo Diner"],
    [503, "PROGRAM_ACCESS_NOT_AVAILABLE", "Chat agents are not available yet"],
    [422, "INVALID_PROGRAM_REQUEST", "This link does not work"],
  ])("says so for %i %s", async (status, code, title) => {
    review = () => refuse(status, code);
    open();
    expect(await screen.findByRole("heading", { name: title })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Allow" })).toBeNull();
  });

  it("points an owner to the switch, and a manager to the owner", async () => {
    review = () => refuse(409, "PROGRAM_ACCESS_OFF");
    const { unmount } = open();
    expect(
      await screen.findByRole("link", { name: "Settings, Security" }),
    ).toHaveAttribute("href", "/admin/settings?tab=security");
    unmount();
    as("MANAGER");
    open();
    expect(await screen.findByText(/An owner can turn them on/)).toBeVisible();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("asks the backend nothing for an address without a request", () => {
    vi.stubGlobal("location", { ...window.location, search: "" });
    open();
    expect(
      screen.getByRole("heading", { name: "This link does not work" }),
    ).toBeVisible();
    expect(sent).toEqual([]);
  });

  it("sends staff to an owner or a manager, or to another account", async () => {
    as("STAFF");
    const user = userEvent.setup();
    open();
    expect(
      screen.getByRole("heading", { name: "Ask an owner or a manager" }),
    ).toBeVisible();
    expect(sent).toEqual([]);
    await user.click(
      screen.getByRole("button", { name: "Use another account" }),
    );
    expect(signOut).toHaveBeenCalled();
  });
});
