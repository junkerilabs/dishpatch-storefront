import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { ChatAgents } from "./chat-agents";

const refuse = (status: number, code: string) =>
  HttpResponse.json(
    { code, status, title: code },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

let settings: { available: boolean; allowed: boolean; address?: string };
let connections: object[];
let asked: string[];
beforeEach(() => {
  settings = { available: true, allowed: true };
  connections = [
    {
      id: "c1",
      programName: "ChatGPT",
      userName: "Demo Owner",
      approvedAt: "2026-12-20T18:00:00Z",
      lastUsedAt: "2026-12-30T18:00:00Z",
    },
    {
      id: "c2",
      programName: "Claude",
      userName: "Demo Manager",
      approvedAt: "2026-12-21T18:00:00Z",
    },
  ];
  asked = [];
  server.use(
    http.get("*/api/v1/admin/program-access-settings", () =>
      HttpResponse.json(settings),
    ),
    http.put("*/api/v1/admin/program-access-settings", async ({ request }) => {
      const { allowed } = (await request.json()) as { allowed: boolean };
      asked.push(`allowed ${allowed}`);
      settings.allowed = allowed;
      if (!allowed) connections = [];
      return HttpResponse.json(settings);
    }),
    http.get("*/api/v1/admin/program-connections", () => {
      asked.push("list");
      return HttpResponse.json({ content: connections });
    }),
    http.delete("*/api/v1/admin/program-connections/:id", ({ params }) => {
      asked.push(`disconnect ${params.id}`);
      connections = connections.filter(
        (one) => (one as { id: string }).id !== params.id,
      );
      return new HttpResponse(null, { status: 204 });
    }),
  );
});

const open = (owner = true) =>
  render(
    <Providers>
      <ChatAgents owner={owner} />
    </Providers>,
  );
const rows = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent);

describe("the switch", () => {
  it("is not there while no chat app could be connected at all", async () => {
    settings = { available: false, allowed: false };
    let read = false;
    server.events.on("response:mocked", () => {
      read = true;
    });
    const { container } = open();
    await waitFor(() => expect(read).toBe(true));
    await new Promise((done) => setTimeout(done, 50));
    expect(container).toHaveTextContent("");
    expect(asked).toEqual([]);
  });

  it("shows the address to type into the chat app, once it is on", async () => {
    settings = {
      available: true,
      allowed: false,
      address: "https://api.example.com/mcp",
    };
    const user = userEvent.setup();
    open();
    await screen.findByText(
      "Turn on to let owners and managers connect a chat app.",
    );
    expect(screen.queryByText(settings.address ?? "")).toBeNull();
    await user.click(screen.getByRole("switch", { name: "Chat agents" }));
    expect(
      await screen.findByText("https://api.example.com/mcp"),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Copy address" }));
    expect(await screen.findByText("Copied")).toBeVisible();
    expect(await navigator.clipboard.readText()).toBe(
      "https://api.example.com/mcp",
    );
  });

  it("goes on at once, and then shows who is connected", async () => {
    settings.allowed = false;
    connections = [];
    const user = userEvent.setup();
    open();
    const chat = await screen.findByRole("switch", { name: "Chat agents" });
    expect(chat).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByRole("table")).toBeNull();
    expect(asked).toEqual([]);
    await user.click(chat);
    expect(await screen.findByText("No chat agents connected.")).toBeVisible();
    expect(chat).toHaveAttribute("aria-checked", "true");
    expect(asked).toEqual(["allowed true", "list"]);
  });

  it("goes off only once the owner has read what that ends", async () => {
    const user = userEvent.setup();
    open();
    const chat = await screen.findByRole("switch", { name: "Chat agents" });
    await user.click(chat);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(
      /All connected chat agents will be disconnected/,
    );
    await user.click(within(dialog).getByRole("button", { name: /Cancel/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(asked).not.toContain("allowed false");

    await user.click(chat);
    await user.click(await screen.findByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(chat).toHaveAttribute("aria-checked", "false"));
    expect(asked).toContain("allowed false");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("says so when it could not be turned on, and stays off", async () => {
    settings.allowed = false;
    server.use(
      http.put("*/api/v1/admin/program-access-settings", () =>
        refuse(503, "PROGRAM_ACCESS_NOT_AVAILABLE"),
      ),
    );
    const user = userEvent.setup();
    open();
    const chat = await screen.findByRole("switch", { name: "Chat agents" });
    await user.click(chat);
    expect(
      await screen.findByText("Chat agents were not turned on"),
    ).toBeVisible();
    expect(chat).toHaveAttribute("aria-checked", "false");
  });

  it("is the owner's: a manager reads whether it is on", async () => {
    settings.allowed = false;
    open(false);
    expect(
      await screen.findByText("Ask an owner to turn this on."),
    ).toBeVisible();
    expect(screen.queryByRole("switch")).toBeNull();
    // Nor does a manager's chat agent see what only an owner sees.
    expect(screen.queryByText(/Payouts/)).toBeNull();
  });

  it("offers to try again when it could not be read", async () => {
    let failing = true;
    server.use(
      http.get("*/api/v1/admin/program-access-settings", () =>
        failing ? refuse(500, "INTERNAL_ERROR") : HttpResponse.json(settings),
      ),
    );
    const user = userEvent.setup();
    open();
    await screen.findByText("Chat agents could not be loaded");
    failing = false;
    await user.click(screen.getByRole("button", { name: /Try again/ }));
    expect(await screen.findByRole("switch")).toBeVisible();
  });
});

describe("what it says", () => {
  it("names what a chat agent reads and what it never can", async () => {
    open();
    await screen.findByRole("switch");
    expect(
      screen.getByText("Payouts, promo codes, and the activity log"),
    ).toBeVisible();
    expect(screen.getByText("Change, add, or delete anything")).toBeVisible();
    expect(
      screen.getByText(
        "See guests’ emails, phone numbers, or street addresses",
      ),
    ).toBeVisible();
  });
});

describe("the connected chat agents", () => {
  it("are listed with who let them in and when they were last used", async () => {
    open();
    await screen.findByText("ChatGPT");
    expect(rows()[0]).toMatch(/ChatGPT.*Demo Owner.*Dec 20.*Dec 30/);
    expect(rows()[1]).toMatch(/Claude.*Demo Manager.*Dec 21.*Never/);
  });

  it("are disconnected one at a time, and the keyboard is not lost", async () => {
    const user = userEvent.setup();
    open();
    await user.click(
      await screen.findByRole("button", {
        name: "Disconnect ChatGPT, connected by Demo Owner",
      }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Disconnect ChatGPT?",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Disconnect" }),
    );
    await waitFor(() => expect(screen.queryByText("ChatGPT")).toBeNull());
    expect(asked).toContain("disconnect c1");
    expect(screen.getByText("Claude")).toBeVisible();
    // On the card's first control, not back at the top of the page.
    await waitFor(() =>
      expect(screen.getByRole("switch", { name: "Chat agents" })).toHaveFocus(),
    );
  });

  it("is gone all the same when someone else disconnected it first", async () => {
    server.use(
      http.delete("*/api/v1/admin/program-connections/:id", () => {
        connections = connections.slice(1);
        return refuse(404, "NOT_FOUND");
      }),
    );
    const user = userEvent.setup();
    open();
    await user.click(
      await screen.findByRole("button", { name: /^Disconnect ChatGPT/ }),
    );
    await user.click(await screen.findByRole("button", { name: "Disconnect" }));
    await waitFor(() => expect(screen.queryByText("ChatGPT")).toBeNull());
    expect(screen.queryByText("Still connected")).toBeNull();
  });

  it("stays in the list, with the reason, when it could not be disconnected", async () => {
    server.use(
      http.delete("*/api/v1/admin/program-connections/:id", () =>
        refuse(500, "INTERNAL_ERROR"),
      ),
    );
    const user = userEvent.setup();
    open();
    await user.click(
      await screen.findByRole("button", { name: /^Disconnect ChatGPT/ }),
    );
    await user.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Still connected")).toBeVisible();
    expect(screen.getByRole("dialog")).toBeVisible();
  });
});
