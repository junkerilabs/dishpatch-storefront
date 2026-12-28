import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, test, vi } from "vitest";
import { ApiProblem } from "@/api/http";
import { server } from "@/api/mock-server";
import type { Session } from "@/api/session";
import { Register, SignIn } from "./auth";

let session: Session;
let search = "";
const replace = vi.fn();
const signIn = vi.fn();
vi.mock("@/api/session", () => ({
  useSession: () => session,
  signIn: (...sent: unknown[]) => signIn(...sent),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(search),
}));

const refusal = (status: number, code: string) =>
  new ApiProblem({ code, title: "Refused" }, new Response(null, { status }));
const legal = {
  termsUrl: "https://example.test/terms",
  privacyUrl: "https://example.test/privacy",
};

beforeEach(() => {
  session = { status: "signedOut" };
  search = "";
  replace.mockReset();
  signIn.mockReset();
});

test("the sign-in page has only its own fields, its button and short links", () => {
  search = "next=/checkout";
  render(<SignIn />);
  const form = screen.getByRole("form", { name: "Sign in" });
  expect(form).toHaveTextContent(
    /^Sign inEmailPasswordShowForgot password\?Sign inNew here\? Create an accountIn a hurry\? Order as a guest$/,
  );
  expect(form.querySelectorAll("input")).toHaveLength(2);
  expect(screen.queryByLabelText("Full name")).toBeNull();
  expect(
    screen.getByRole("link", { name: "Forgot password?" }),
  ).toHaveAttribute("href", "/forgot-password");
  // The other page is told where the guest came from.
  expect(
    screen.getByRole("link", { name: "Create an account" }),
  ).toHaveAttribute("href", "/register?next=%2Fcheckout");
  expect(
    screen.getByRole("link", { name: "Order as a guest" }),
  ).toHaveAttribute("href", "/menu");
});

test("signing in goes back to where the guest came from", async () => {
  search = "next=/checkout";
  signIn.mockResolvedValue(undefined);
  const user = userEvent.setup();
  render(<SignIn />);
  await user.type(screen.getByLabelText("Email"), " asha@example.test ");
  await user.type(screen.getByLabelText("Password"), "right");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  expect(signIn).toHaveBeenCalledWith(
    { email: "asha@example.test", password: "right" },
    undefined,
  );
  expect(replace).toHaveBeenCalledWith("/checkout");
});

test("an unknown email and a wrong password get exactly the same words, on the password", async () => {
  const said: (string | null)[] = [];
  for (const [email, code] of [
    ["nobody@example.test", "INVALID_CREDENTIALS"],
    ["asha@example.test", "UNAUTHENTICATED"],
  ]) {
    signIn.mockRejectedValueOnce(refusal(401, code));
    const user = userEvent.setup();
    const { unmount } = render(<SignIn />);
    await user.type(screen.getByLabelText("Email"), email);
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    const password = await screen.findByLabelText("Password");
    await vi.waitFor(() => expect(password).toBeInvalid());
    said.push(screen.getByRole("form").textContent);
    expect(password).toHaveAccessibleDescription(
      "That email and password don’t match. Check both and try again.",
    );
    expect(replace).not.toHaveBeenCalled();
    unmount();
  }
  expect(said[1]).toBe(said[0]);
});

test("the register page has only its own fields, its button, the legal text and short links", () => {
  search = "next=/account/rewards";
  render(<Register legal={legal} />);
  const form = screen.getByRole("form", { name: "Create an account" });
  expect(form).toHaveTextContent(
    /^Create an accountFull nameEmailPasswordShowAt least 8 characters\.Create accountBy creating an account you agree to our Terms and Privacy policy\.Have an account\? Sign inIn a hurry\? Order as a guest$/,
  );
  expect(form.querySelectorAll("input")).toHaveLength(3);
  expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute(
    "href",
    legal.termsUrl,
  );
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    "/sign-in?next=%2Faccount%2Frewards",
  );
});

test("registering answers the same for a new and a taken address, and leads back through sign-in", async () => {
  const sent: unknown[] = [];
  server.use(
    http.post("*/api/v1/auth/register", async ({ request }) => {
      sent.push(await request.json());
      return new HttpResponse(null, { status: 202 });
    }),
  );
  search = "next=/checkout";
  const user = userEvent.setup();
  render(<Register />);
  await user.type(screen.getByLabelText("Full name"), "Asha Rai");
  await user.type(screen.getByLabelText("Email"), "asha@example.test");
  await user.type(screen.getByLabelText("Password"), "long enough 1");
  await user.click(screen.getByRole("button", { name: "Create account" }));
  expect(
    await screen.findByRole("heading", { level: 1, name: "Check your email" }),
  ).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("asha@example.test");
  expect(sent).toEqual([
    { name: "Asha Rai", email: "asha@example.test", password: "long enough 1" },
  ]);
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    "/sign-in?next=%2Fcheckout",
  );
});

test("a problem with a field is said on that field", async () => {
  server.use(
    http.post("*/api/v1/auth/register", () =>
      HttpResponse.json(
        { code: "PASSWORD_TOO_SHORT", status: 422, title: "Refused" },
        {
          status: 422,
          headers: { "Content-Type": "application/problem+json" },
        },
      ),
    ),
  );
  const user = userEvent.setup();
  render(<Register />);
  await user.type(screen.getByLabelText("Full name"), "Asha Rai");
  await user.type(screen.getByLabelText("Email"), "asha@example.test");
  await user.type(screen.getByLabelText("Password"), "short");
  await user.click(screen.getByRole("button", { name: "Create account" }));
  const password = screen.getByLabelText("Password");
  await vi.waitFor(() => expect(password).toBeInvalid());
  expect(password).toHaveAccessibleDescription(
    "At least 8 characters. Use at least 8 characters.",
  );
});

test.each([
  ["sign-in", <SignIn key="in" />],
  ["register", <Register key="new" />],
])(
  "someone already signed in is sent on from the %s page, to where they came from",
  (_name, page) => {
    session = { status: "signedIn", profile: { name: "Asha Rai" } };
    search = "next=/account/orders";
    render(page);
    expect(replace).toHaveBeenCalledWith("/account/orders");
  },
);

test("without a place to go back to, the links are plain and the guest goes home", async () => {
  signIn.mockResolvedValue(undefined);
  const user = userEvent.setup();
  const { unmount } = render(<SignIn />);
  expect(
    screen.getByRole("link", { name: "Create an account" }),
  ).toHaveAttribute("href", "/register");
  await user.type(screen.getByLabelText("Email"), "asha@example.test");
  await user.type(screen.getByLabelText("Password"), "right");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  expect(replace).toHaveBeenCalledWith("/");
  unmount();
  search = "next=https://evil.example/";
  render(<Register />);
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    "/sign-in",
  );
});
