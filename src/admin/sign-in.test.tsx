import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiProblem } from "@/api/http";
import { server } from "@/api/mock-server";
import { signInProblem, waitMessage } from "./sign-in-problems";

// The real widget loads Cloudflare's script. Here it is a button that hands
// over a new token each time, which is all the form needs from it.
let made = 0;
vi.mock("@marsidev/react-turnstile", () => ({
  Turnstile: ({ onSuccess }: { onSuccess: (token: string) => void }) => (
    <button
      type="button"
      onClick={() => {
        made += 1;
        onSuccess(`bot-${made}`);
      }}
    >
      I am a person
    </button>
  ),
}));

// The shell reads the address. In these tests it is the orders screen.
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/orders",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

beforeEach(() => {
  made = 0;
});
afterEach(() => vi.useRealTimers());

// The code boxes look for a password manager's badge beside them. jsdom has
// no layout to ask.
document.elementFromPoint = () => null;

const site = {
  restaurant: "Example Kitchen",
  turnstileSiteKey: undefined as string | undefined,
  consoleOrigin: "",
};

// Each test is a freshly loaded page with no session in memory.
async function show(over: Partial<typeof site> = {}) {
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.resetModules();
  const { Providers } = await import("@/lib/providers");
  const { AdminGate } = await import("./admin-gate");
  return render(
    <Providers>
      <AdminGate site={{ ...site, ...over }}>
        <h1>Dashboard</h1>
      </AdminGate>
    </Providers>,
  );
}

const noSessionYet = [
  http.get("*/api/v1/locations", () => HttpResponse.json({ content: [] })),
  http.get("*/api/v1/auth/csrf", () => new HttpResponse(null, { status: 204 })),
  http.post("*/api/v1/auth/refresh", () =>
    HttpResponse.json({ code: "UNAUTHENTICATED" }, { status: 401 }),
  ),
];
const refuse = (status: number, code: string, headers?: HeadersInit) =>
  HttpResponse.json({ code, requestId: "req-1" }, { status, headers });

async function fill(user: ReturnType<typeof userEvent.setup>, password = "pw") {
  await user.type(await screen.findByLabelText("Email"), "a@example.test");
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: "Sign in" }));
}

describe("the admin's sign-in page", () => {
  it("shows only the fields, Sign in and a way back in, and links back to the site", async () => {
    server.use(...noSessionYet);
    await show();
    expect(
      await screen.findByRole("heading", { name: "Sign in" }),
    ).toBeVisible();
    // Nothing about codes, apps or who has an account before the password.
    expect(screen.getByRole("main")).toHaveTextContent(
      /^Sign inEmailPasswordSign inForgot password\?$/,
    );
    expect(screen.queryByLabelText("Code")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Go to Example Kitchen’s site" }),
    ).toHaveAttribute("href", "/");
    expect(screen.queryByRole("heading", { name: "Dashboard" })).toBeNull();
  });

  it("gives a wrong email and a wrong password the same message", async () => {
    const messages: string[] = [];
    for (const code of ["INVALID_CREDENTIALS", "UNAUTHENTICATED"]) {
      server.use(
        ...noSessionYet,
        http.post("*/api/v1/auth/login", () => refuse(401, code)),
      );
      const user = userEvent.setup();
      const { unmount } = await show();
      await fill(user);
      const password = screen.getByLabelText("Password");
      await waitFor(() => expect(password).toBeInvalid());
      messages.push(
        document.getElementById(
          (password.getAttribute("aria-describedby") ?? "").trim(),
        )?.textContent ?? "",
      );
      // The server's own words never reach the page.
      expect(screen.queryByText(code)).toBeNull();
      unmount();
    }
    expect(messages[0]).toBe(
      "That email and password don’t match. Check both and try again.",
    );
    expect(messages[1]).toBe(messages[0]);
  });

  it("says when to try again after too many tries, and holds the button until then", async () => {
    let tries = 0;
    server.use(
      ...noSessionYet,
      http.post("*/api/v1/auth/login", () => {
        tries += 1;
        return refuse(429, "RATE_LIMITED", { "Retry-After": "120" });
      }),
    );
    const user = userEvent.setup();
    await show();
    await fill(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many tries. You can try again in 2 minutes.",
    );
    const button = screen.getByRole("button", { name: "Sign in" });
    expect(button).toBeDisabled();
    await user.click(button);
    await user.type(screen.getByLabelText("Password"), "{Enter}");
    expect(tries).toBe(1);
  });

  it("gives the button back when the wait is over", async () => {
    server.use(
      ...noSessionYet,
      http.post("*/api/v1/auth/login", () =>
        refuse(429, "RATE_LIMITED", { "Retry-After": "2" }),
      ),
    );
    const user = userEvent.setup();
    await show();
    await fill(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /try again in [12] seconds?/,
    );
    await waitFor(
      () =>
        expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled(),
      { timeout: 4000 },
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "You can try again now.",
    );
  });

  it("shows the bot check from the first try, and sends a new token with each", async () => {
    const tokens: (string | null)[] = [];
    server.use(
      ...noSessionYet,
      http.post("*/api/v1/auth/login", ({ request }) => {
        tokens.push(request.headers.get("X-Turnstile-Token"));
        return [
          refuse(401, "INVALID_CREDENTIALS"),
          refuse(400, "TURNSTILE_FAILED"),
          HttpResponse.json({ accessToken: "t" }),
        ][tokens.length - 1];
      }),
      http.get("*/api/v1/me", () =>
        HttpResponse.json({ email: "a@example.test", roles: ["STAFF"] }),
      ),
    );
    const user = userEvent.setup();
    await show({ turnstileSiteKey: "site-key" });
    const check = await screen.findByRole("button", { name: "I am a person" });
    // The check itself, and no words about it.
    expect(screen.getByRole("main")).toHaveTextContent(
      /^Sign inEmailPasswordI am a personSign inForgot password\?$/,
    );
    await fill(user);
    const send = screen.getByRole("button", { name: "Sign in" });
    expect(send).toBeDisabled();
    expect(tokens).toEqual([]);
    await user.click(check);
    await user.click(send);
    await waitFor(() =>
      expect(screen.getByLabelText("Password")).toBeInvalid(),
    );
    expect(send).toBeDisabled();
    await user.click(check);
    await user.click(send);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The check did not pass. Do it again, then sign in.",
    );
    await user.click(check);
    await user.click(send);
    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    expect(tokens).toEqual(["bot-1", "bot-2", "bot-3"]);
  });

  it("says so when the backend wants a check the page does not have", async () => {
    server.use(
      ...noSessionYet,
      http.post("*/api/v1/auth/login", () => refuse(400, "TURNSTILE_REQUIRED")),
    );
    const user = userEvent.setup();
    await show();
    await fill(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The security check could not load. Reload the page, then try again.",
    );
  });

  it("asks for a new check when coming back from the reset form", async () => {
    server.use(...noSessionYet);
    const user = userEvent.setup();
    await show({ turnstileSiteKey: "site-key" });
    await user.click(
      await screen.findByRole("button", { name: "I am a person" }),
    );
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Forgot password?" }));
    await user.click(screen.getByRole("button", { name: "Back to sign in" }));
    expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled();
  });

  it("lets staff, a manager and an owner in, on the page they asked for", async () => {
    for (const role of ["STAFF", "MANAGER", "OWNER"]) {
      server.use(
        ...noSessionYet,
        http.post("*/api/v1/auth/login", () =>
          HttpResponse.json({ accessToken: "t" }),
        ),
        http.get("*/api/v1/me", () =>
          HttpResponse.json({ email: "a@example.test", roles: [role] }),
        ),
      );
      const user = userEvent.setup();
      const { unmount } = await show();
      await fill(user);
      expect(
        await screen.findByRole("heading", { name: "Dashboard" }),
      ).toBeVisible();
      unmount();
    }
  });

  // The backend's second step: the same request again, with the code in it.
  const secondStep = (sent: unknown[]) => [
    ...noSessionYet,
    http.post("*/api/v1/auth/login", async ({ request }) => {
      const body = (await request.json()) as { code?: string };
      sent.push(body);
      if (!body.code) return refuse(403, "SECOND_FACTOR_REQUIRED");
      return body.code === "123456" || body.code === "k7m2-p9xq-4tzw"
        ? HttpResponse.json({ accessToken: "t" })
        : refuse(422, "INVALID_SECOND_FACTOR_CODE");
    }),
    http.get("*/api/v1/me", () =>
      HttpResponse.json({ email: "a@example.test", roles: ["OWNER"] }),
    ),
  ];

  it("asks an account with a second step for its code, and lets a right one in", async () => {
    const sent: unknown[] = [];
    server.use(...secondStep(sent));
    const user = userEvent.setup();
    await show();
    await fill(user);
    expect(
      await screen.findByRole("heading", { name: "Enter your code" }),
    ).toBeVisible();
    // Nothing is said to be wrong: the password was right.
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("main")).not.toHaveTextContent(
      /authenticator|\bapp\b/i,
    );
    const code = screen.getByLabelText("Code");
    expect(code).toHaveAttribute("autocomplete", "one-time-code");
    expect(code).toHaveAttribute("inputmode", "numeric");
    // The sixth digit sends the form, with the email and password again.
    await user.type(code, "123456");
    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    expect(sent).toEqual([
      { email: "a@example.test", password: "pw" },
      { email: "a@example.test", password: "pw", code: "123456" },
    ]);
  });

  it("sends a code typed before the next bot check is done as soon as it is", async () => {
    const sent: unknown[] = [];
    const tokens: (string | null)[] = [];
    server.use(...secondStep(sent));
    server.events.on("request:start", ({ request }) => {
      if (request.url.endsWith("/auth/login"))
        tokens.push(request.headers.get("X-Turnstile-Token"));
    });
    const user = userEvent.setup();
    await show({ turnstileSiteKey: "site-key" });
    const check = await screen.findByRole("button", { name: "I am a person" });
    await user.click(check);
    await fill(user);
    await user.type(await screen.findByLabelText("Code"), "123456");
    expect(sent).toHaveLength(1);
    // Going back drops the code: the password is not sent by itself.
    await user.click(screen.getByRole("button", { name: "Back to sign in" }));
    await user.click(check);
    expect(sent).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await user.type(await screen.findByLabelText("Code"), "123456");
    expect(sent).toHaveLength(2);
    await user.click(check);
    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    expect(sent.at(-1)).toMatchObject({ code: "123456" });
    expect(tokens).toEqual(["bot-1", "bot-2", "bot-3"]);
    server.events.removeAllListeners();
  });

  it("says in plain words that a code is wrong or too old, and takes another", async () => {
    const sent: unknown[] = [];
    server.use(...secondStep(sent));
    const user = userEvent.setup();
    await show();
    await fill(user);
    const code = await screen.findByLabelText("Code");
    await user.type(code, "000000");
    await waitFor(() => expect(code).toBeInvalid());
    expect(code).toHaveAccessibleDescription(
      "That code is not right, or its time ran out. Try a new code.",
    );
    expect(code).toHaveValue("");
    expect(screen.queryByText("INVALID_SECOND_FACTOR_CODE")).toBeNull();
    await user.type(code, "123456");
    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
  });

  it("takes a recovery code instead of the app's code", async () => {
    const sent: unknown[] = [];
    server.use(...secondStep(sent));
    const user = userEvent.setup();
    await show();
    await fill(user);
    await user.click(
      await screen.findByRole("button", { name: "Use a recovery code" }),
    );
    const code = screen.getByLabelText("Recovery code");
    // An empty code is not sent.
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(code).toBeInvalid());
    expect(sent).toHaveLength(1);
    await user.type(code, "nope");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() =>
      expect(code).toHaveAccessibleDescription(
        "That recovery code is not right, or it was used before. Check it and try again.",
      ),
    );
    await user.type(code, " k7m2-p9xq-4tzw ");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    expect(sent.at(-1)).toMatchObject({ code: "k7m2-p9xq-4tzw" });
  });

  it("has someone set up the code app their restaurant asks for, before any screen", async () => {
    server.use(
      ...noSessionYet,
      http.post("*/api/v1/auth/login", () =>
        HttpResponse.json({
          accessToken: "no-roles",
          secondFactorSetupRequired: true,
        }),
      ),
      http.get("*/api/v1/me", () =>
        HttpResponse.json({ id: "s", name: "Sam", roles: ["STAFF"] }),
      ),
      http.post("*/api/v1/me/authenticator", () =>
        HttpResponse.json({
          secret: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",
          otpauthUri: "otpauth://totp/Example",
          qrCode: "data:image/png;base64,",
        }),
      ),
      http.post("*/api/v1/me/authenticator/confirmation", () =>
        HttpResponse.json({
          accessToken: "with-roles",
          recoveryCodes: ["AAAAA-BBBBB"],
        }),
      ),
    );
    const user = userEvent.setup();
    await show();
    await fill(user);
    expect(
      await screen.findByRole("heading", { name: "Set up your code app" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Dashboard" })).toBeNull();
    await user.type(screen.getByLabelText("Your password"), "pw");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.type(
      await screen.findByLabelText("Code from your app"),
      "123456",
    );
    await user.click(screen.getByRole("button", { name: "Turn on" }));
    // The codes stay on the page until they are put away.
    expect(await screen.findByText("AAAAA-BBBBB")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Dashboard" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "I have saved them" }));
    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
  });

  it("goes back to the password from the code step", async () => {
    server.use(...secondStep([]));
    const user = userEvent.setup();
    await show();
    await fill(user);
    await user.click(
      await screen.findByRole("button", { name: "Back to sign in" }),
    );
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(screen.getByLabelText("Password")).toBeVisible();
    expect(screen.queryByLabelText("Code")).toBeNull();
  });

  it("says the session ended, when it ended while they were working", async () => {
    let signedIn = true;
    server.use(
      http.get("*/api/v1/locations", () => HttpResponse.json({ content: [] })),
      http.get(
        "*/api/v1/auth/csrf",
        () => new HttpResponse(null, { status: 204 }),
      ),
      http.post("*/api/v1/auth/refresh", () =>
        signedIn
          ? HttpResponse.json({ accessToken: "t" })
          : refuse(401, "INVALID_REFRESH_TOKEN"),
      ),
      http.get("*/api/v1/me", () =>
        signedIn
          ? HttpResponse.json({ email: "a@example.test", roles: ["OWNER"] })
          : refuse(401, "ACCESS_TOKEN_OUTDATED"),
      ),
    );
    await show();
    await screen.findByRole("heading", { name: "Dashboard" });
    signedIn = false;
    const { getProfile } = await import(
      "@/api/generated/endpoints/profile-controller/profile-controller"
    );
    await act(async () => {
      await getProfile().catch(() => {});
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Your session has ended. Sign in again to carry on where you were.",
    );
    expect(screen.queryByRole("heading", { name: "Dashboard" })).toBeNull();
  });

  it("sends a reset link and answers the same whether or not the email is known", async () => {
    const asked: unknown[] = [];
    server.use(
      ...noSessionYet,
      http.post("*/api/v1/auth/password/forgot", async ({ request }) => {
        asked.push(await request.json());
        return new HttpResponse(null, { status: 202 });
      }),
    );
    const user = userEvent.setup();
    await show();
    await user.type(await screen.findByLabelText("Email"), "a@example.test");
    await user.click(screen.getByRole("button", { name: "Forgot password?" }));
    // The email typed on the sign-in form is carried over.
    expect(screen.getByLabelText("Email")).toHaveValue("a@example.test");
    await user.click(screen.getByRole("button", { name: "Send the link" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "If a@example.test has a staff account at Example Kitchen, we have sent it a link to choose a new password. The link works once.",
    );
    expect(asked).toEqual([{ email: "a@example.test" }]);
    await user.click(screen.getByRole("button", { name: "Back to sign in" }));
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });

  it("asks for an email before sending a reset link", async () => {
    let asked = false;
    server.use(
      ...noSessionYet,
      http.post("*/api/v1/auth/password/forgot", () => {
        asked = true;
        return new HttpResponse(null, { status: 202 });
      }),
    );
    const user = userEvent.setup();
    await show();
    await user.click(
      await screen.findByRole("button", { name: "Forgot password?" }),
    );
    await user.click(screen.getByRole("button", { name: "Send the link" }));
    expect(screen.getByLabelText("Email")).toBeInvalid();
    expect(asked).toBe(false);
  });
});

describe("choosing a new password", () => {
  async function showReset(token: string | undefined) {
    const { ResetPassword } = await import("./reset-password");
    return render(<ResetPassword token={token} />);
  }
  const csrf = http.get(
    "*/api/v1/auth/csrf",
    () => new HttpResponse(null, { status: 204 }),
  );

  it("saves the password with the link's token and points to sign-in", async () => {
    const sent: unknown[] = [];
    server.use(
      csrf,
      http.post("*/api/v1/auth/password/reset", async ({ request }) => {
        sent.push(await request.json());
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    await showReset("tok-1");
    await user.type(screen.getByLabelText("New password"), "a long new one");
    await user.type(
      screen.getByLabelText("New password again"),
      "a long new one",
    );
    await user.click(
      screen.getByRole("button", { name: "Save the new password" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Password changed" }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/admin",
    );
    expect(sent).toEqual([{ token: "tok-1", password: "a long new one" }]);
  });

  it("does not send two passwords that differ", async () => {
    let asked = false;
    server.use(
      csrf,
      http.post("*/api/v1/auth/password/reset", () => {
        asked = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    await showReset("tok-1");
    await user.type(screen.getByLabelText("New password"), "a long new one");
    await user.type(screen.getByLabelText("New password again"), "another");
    await user.click(
      screen.getByRole("button", { name: "Save the new password" }),
    );
    expect(screen.getByLabelText("New password")).toHaveAccessibleDescription(
      /The two passwords are not the same\./,
    );
    expect(asked).toBe(false);
  });

  it("explains an unsafe password and a used link", async () => {
    let code = "PASSWORD_COMPROMISED";
    server.use(
      csrf,
      http.post("*/api/v1/auth/password/reset", () => refuse(422, code)),
    );
    const user = userEvent.setup();
    await showReset("tok-1");
    const save = async () => {
      await user.clear(screen.getByLabelText("New password"));
      await user.clear(screen.getByLabelText("New password again"));
      await user.type(screen.getByLabelText("New password"), "password123");
      await user.type(
        screen.getByLabelText("New password again"),
        "password123",
      );
      await user.click(
        screen.getByRole("button", { name: "Save the new password" }),
      );
    };
    await save();
    await waitFor(() =>
      expect(screen.getByLabelText("New password")).toHaveAccessibleDescription(
        /known leak/,
      ),
    );
    code = "INVALID_RESET_TOKEN";
    await save();
    expect(
      await screen.findByRole("heading", {
        name: "This link no longer works",
      }),
    ).toBeVisible();
  });

  it("says so when the address has no token", async () => {
    await showReset(undefined);
    expect(
      screen.getByRole("heading", { name: "This link no longer works" }),
    ).toBeVisible();
  });
});

describe("what a refused sign-in means", () => {
  const problem = (status: number, code?: string, headers?: HeadersInit) =>
    new ApiProblem({ code }, new Response(null, { status, headers }));

  it("is chosen by status and code", () => {
    expect(signInProblem(new TypeError("offline")).kind).toBe("other");
    expect(signInProblem(problem(401, "INVALID_CREDENTIALS")).kind).toBe(
      "credentials",
    );
    expect(
      signInProblem(
        problem(429, "RATE_LIMITED", { "Retry-After": "30" }),
        1000,
      ),
    ).toEqual({ kind: "wait", until: 31_000, at: 1000 });
    expect(signInProblem(problem(429), 5)).toEqual({
      kind: "wait",
      until: undefined,
      at: 5,
    });
    expect(signInProblem(problem(400, "TURNSTILE_REQUIRED"))).toEqual({
      kind: "botCheck",
      text: undefined,
    });
    expect(signInProblem(problem(400, "TURNSTILE_FAILED"))).toMatchObject({
      kind: "botCheck",
      text: expect.stringContaining("did not pass"),
    });
    expect(
      signInProblem(problem(409, "STAFF_EMAIL_NOT_VERIFIED")),
    ).toMatchObject({
      kind: "other",
      text: expect.stringContaining("Confirm your email"),
    });
    expect(signInProblem(problem(403, "SECOND_FACTOR_REQUIRED"))).toEqual({
      kind: "secondStep",
    });
    expect(signInProblem(problem(422, "INVALID_SECOND_FACTOR_CODE"))).toEqual({
      kind: "code",
    });
    expect(signInProblem(problem(503))).toMatchObject({
      kind: "other",
      text: expect.stringContaining("server had a problem"),
    });
  });

  it("counts a wait down in plain words", () => {
    expect(waitMessage(undefined)).toBe(
      "Too many tries. Wait a little and try again.",
    );
    expect(waitMessage(120_000, 0)).toBe(
      "Too many tries. You can try again in 2 minutes.",
    );
    expect(waitMessage(45_000, 0)).toBe(
      "Too many tries. You can try again in 45 seconds.",
    );
    expect(waitMessage(1000, 1000)).toBe("You can try again now.");
  });
});
