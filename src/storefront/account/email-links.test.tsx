import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { StrictMode } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { server } from "@/api/mock-server";
import type { Session } from "@/api/session";
import { EmailLink } from "./email-links";

let session: Session;
vi.mock("@/api/session", () => ({ useSession: () => session }));

const refused = (status: number, headers = {}) =>
  HttpResponse.json(
    { code: "REFUSED", status, title: "Refused" },
    {
      status,
      headers: { "Content-Type": "application/problem+json", ...headers },
    },
  );
const open = (address: string) =>
  window.history.replaceState(null, "", address);

beforeEach(() => {
  session = { status: "signedOut" };
});

test("a good link confirms the email once and its token leaves the address", async () => {
  const tokens: unknown[] = [];
  server.use(
    http.post("*/api/v1/auth/email/verify", async ({ request }) => {
      tokens.push(await request.json());
      return new HttpResponse(null, { status: 204 });
    }),
  );
  open("/verify-email?token=abc123&from=mail");
  // React runs an effect twice here, as it does while developing.
  render(
    <StrictMode>
      <EmailLink kind="verify" />
    </StrictMode>,
  );
  expect(
    await screen.findByRole("heading", { name: "Your email is confirmed" }),
  ).toBeInTheDocument();
  expect(tokens).toEqual([{ token: "abc123" }]);
  expect(window.location.search).toBe("?from=mail");
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    "/sign-in",
  );
});

test("an old link says so and a guest is sent to sign in for a new one", async () => {
  server.use(http.post("*/api/v1/auth/email/verify", () => refused(422)));
  open("/verify-email?token=old");
  render(<EmailLink kind="verify" />);
  expect(
    await screen.findByRole("heading", { name: "This link no longer works" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("works once");
  expect(
    screen.getByRole("link", { name: "Sign in to send a new link" }),
  ).toHaveAttribute("href", "/sign-in?next=%2Fverify-email");
});

test("a signed-in customer sends themselves a new link", async () => {
  let sent = 0;
  server.use(
    http.post("*/api/v1/auth/email/verify", () => refused(422)),
    http.post("*/api/v1/me/email/verification", () => {
      sent += 1;
      return new HttpResponse(null, { status: 202 });
    }),
  );
  session = {
    status: "signedIn",
    profile: { email: "asha@example.test", emailVerified: false },
  };
  open("/verify-email?token=old");
  render(<EmailLink kind="verify" />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Send a new link" }),
  );
  expect(
    await screen.findByText("A new link is on its way to asha@example.test."),
  ).toBeInTheDocument();
  expect(sent).toBe(1);
});

test("someone whose email is already confirmed is told so", async () => {
  server.use(http.post("*/api/v1/auth/email/verify", () => refused(422)));
  session = {
    status: "signedIn",
    profile: { email: "asha@example.test", emailVerified: true },
  };
  open("/verify-email?token=used");
  render(<EmailLink kind="verify" />);
  expect(
    await screen.findByText("Your email address is already confirmed."),
  ).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
});

test("the page opened without a link asks nothing of the backend", async () => {
  let asked = 0;
  server.use(
    http.post("*/api/v1/auth/email/verify", () => {
      asked += 1;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  open("/verify-email?token=%3Cscript%3E");
  render(<EmailLink kind="verify" />);
  expect(
    await screen.findByRole("heading", { name: "Confirm your email" }),
  ).toBeInTheDocument();
  expect(asked).toBe(0);
  expect(window.location.search).toBe("");
});

test("too many tries says how long to wait", async () => {
  server.use(
    http.post("*/api/v1/auth/email/verify", () =>
      refused(429, { "Retry-After": "120" }),
    ),
  );
  open("/verify-email?token=abc");
  render(<EmailLink kind="verify" />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Please wait 2 minutes",
  );
});

test("a trouble on our side is not blamed on the link", async () => {
  server.use(http.post("*/api/v1/auth/email/verify", () => refused(500)));
  open("/verify-email?token=abc");
  render(<EmailLink kind="verify" />);
  expect(
    await screen.findByRole("heading", {
      name: "We could not confirm it just now",
    }),
  ).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
});

test("a changed sign-in email is confirmed, and an old link sends them to their account", async () => {
  const tokens: unknown[] = [];
  server.use(
    http.post("*/api/v1/auth/email/confirm", async ({ request }) => {
      const sent = (await request.json()) as { token: string };
      tokens.push(sent.token);
      return sent.token === "good"
        ? new HttpResponse(null, { status: 204 })
        : refused(422);
    }),
  );
  open("/confirm-email?token=good");
  const first = render(<EmailLink kind="change" />);
  expect(
    await screen.findByRole("heading", {
      name: "Your sign-in email is changed",
    }),
  ).toBeInTheDocument();
  first.unmount();

  open("/confirm-email?token=old");
  render(<EmailLink kind="change" />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Your sign-in email has not changed.",
  );
  expect(
    screen.getByRole("link", { name: "Go to your account" }),
  ).toHaveAttribute("href", "/sign-in?next=%2Faccount");
  expect(tokens).toEqual(["good", "old"]);
});
