import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { expect, test } from "vitest";
import { server } from "@/api/mock-server";
import { ResetPassword } from "./reset-password";

const refused = (status: number, code: string) =>
  HttpResponse.json(
    { code, status, title: code },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

async function choose(password: string, again = password) {
  await userEvent.type(screen.getByLabelText("New password"), password);
  await userEvent.type(screen.getByLabelText("New password again"), again);
  await userEvent.click(
    screen.getByRole("button", { name: "Save password and continue" }),
  );
}

test("an invited person chooses a password and goes on to the admin", async () => {
  const sent: unknown[] = [];
  server.use(
    http.post("*/api/v1/auth/password/reset", async ({ request }) => {
      sent.push(await request.json());
      return new HttpResponse(null, { status: 204 });
    }),
  );
  window.history.replaceState(null, "", "/accept-invite?token=invite-1");
  render(
    <ResetPassword
      purpose="invite"
      restaurant="Namche Kitchen"
      token="invite-1"
    />,
  );
  expect(
    screen.getByRole("heading", { name: "Join Namche Kitchen" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Staff invitation")).toBeInTheDocument();
  // The token is out of the address before anything is typed.
  expect(window.location.search).toBe("");

  await choose("a long password", "another one");
  expect(
    screen.getByText("The two passwords are not the same."),
  ).toBeInTheDocument();
  expect(sent).toEqual([]);

  await userEvent.clear(screen.getByLabelText("New password again"));
  await userEvent.type(
    screen.getByLabelText("New password again"),
    "a long password",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Save password and continue" }),
  );
  expect(
    await screen.findByRole("heading", { name: "You are all set" }),
  ).toBeInTheDocument();
  expect(sent).toEqual([{ token: "invite-1", password: "a long password" }]);
  expect(
    screen.getByRole("link", { name: "Sign in to the admin" }),
  ).toHaveAttribute("href", "/admin");
});

test("a used or old invitation says so", async () => {
  server.use(
    http.post("*/api/v1/auth/password/reset", () =>
      refused(422, "INVALID_RESET_TOKEN"),
    ),
  );
  render(<ResetPassword purpose="invite" token="old" />);
  expect(
    screen.getByRole("heading", { name: "Join the team" }),
  ).toBeInTheDocument();
  await choose("a long password");
  expect(
    await screen.findByRole("heading", {
      name: "This invitation no longer works",
    }),
  ).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Ask the person who invited you to send a new one.",
  );
});

test("an invitation opened without its link says so", () => {
  render(<ResetPassword purpose="invite" token={undefined} />);
  expect(
    screen.getByRole("heading", { name: "This invitation no longer works" }),
  ).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).toBeNull();
});

test("a password the backend refuses is explained beside the field", async () => {
  server.use(
    http.post("*/api/v1/auth/password/reset", () =>
      refused(400, "PASSWORD_COMPROMISED"),
    ),
  );
  render(<ResetPassword purpose="invite" token="t" />);
  await choose("password1");
  expect(await screen.findByText(/known leak/)).toBeInTheDocument();
});

test("a reset link keeps its own words", () => {
  render(<ResetPassword token="t" />);
  expect(
    screen.getByRole("heading", { name: "Choose a new password" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Save the new password" }),
  ).toBeInTheDocument();
});
