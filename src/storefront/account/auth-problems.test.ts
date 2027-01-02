import { expect, it } from "vitest";
import { ApiProblem } from "@/api/http";
import { authProblem, returnPath } from "./auth-problems";

const refused = (
  status: number,
  code: string,
  headers: Record<string, string> = {},
  errors?: { field: string; message: string }[],
) =>
  new ApiProblem(
    { status, code, title: code, errors },
    new Response(null, { status, headers }),
  );

it("goes back only to a path on this site", () => {
  expect(returnPath("/checkout")).toBe("/checkout");
  expect(returnPath("/menu?item=1")).toBe("/menu?item=1");
  for (const elsewhere of [
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/.//evil.example",
    "/x/..//evil.example",
    "/%2e//evil.example",
    "javascript:alert(1)",
    "/sign-in?next=/sign-in",
    "/register?next=/checkout",
    "",
    null,
  ])
    expect(returnPath(elsewhere)).toBe("/");
});

it("says the same for a wrong email and a wrong password", () => {
  expect(authProblem(refused(401, "INVALID_CREDENTIALS"), "signIn")).toEqual({
    text: "That email and password don’t match. Check both and try again.",
    field: "password",
  });
});

it("says how long to wait", () => {
  expect(
    authProblem(
      refused(429, "RATE_LIMITED", { "Retry-After": "120" }),
      "signIn",
    ).text,
  ).toBe("Too many attempts. Try again in 2 minutes.");
  expect(authProblem(refused(429, "RATE_LIMITED"), "register").text).toMatch(
    /Try again later/,
  );
});

it("asks for the bot check when the backend wants it", () => {
  expect(
    authProblem(refused(400, "TURNSTILE_REQUIRED"), "signIn").botCheck,
  ).toBe(true);
  expect(
    authProblem(refused(400, "TURNSTILE_FAILED"), "register").botCheck,
  ).toBe(true);
});

it("puts a password the backend refuses on the password field", () => {
  expect(authProblem(refused(400, "PASSWORD_TOO_SHORT"), "register")).toEqual({
    text: "Use at least 8 characters.",
    field: "password",
  });
  expect(
    authProblem(refused(400, "PASSWORD_COMPROMISED"), "register").field,
  ).toBe("password");
});

it("says to confirm the email first", () => {
  expect(
    authProblem(refused(403, "EMAIL_NOT_VERIFIED"), "signIn").text,
  ).toMatch(/First confirm your email with the link we sent you/);
});

it("puts a field error on its field", () => {
  expect(
    authProblem(
      refused(400, "VALIDATION_FAILED", {}, [
        { field: "email", message: "must be a well-formed email address" },
      ]),
      "register",
    ),
  ).toEqual({ text: "Enter a valid email address.", field: "email" });
});

it("has words for a failure, with the reference", () => {
  expect(authProblem(new Error("offline"), "signIn").text).toMatch(
    /Couldn't connect/,
  );
  expect(authProblem(refused(500, "INTERNAL"), "register").text).toMatch(
    /went wrong/,
  );
});
