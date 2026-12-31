import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AppCheck } from "./app-check";
import { isAppForm } from "./forms";

type Widget = {
  options: { action: string };
  onSuccess: (token: string) => void;
  onExpire: () => void;
  onError: () => void;
};
let widget: Widget;
// Cloudflare's widget, driven by hand: the test says what it reports.
vi.mock("@marsidev/react-turnstile", () => ({
  Turnstile: (props: Widget) => {
    widget = props;
    return <div data-testid="check" />;
  },
}));

const postMessage = vi.fn<(message: string) => void>();
const told = () => postMessage.mock.calls.map(([one]) => JSON.parse(one));

beforeEach(() => {
  postMessage.mockReset();
  window.ReactNativeWebView = { postMessage };
});
afterEach(() => {
  delete window.ReactNativeWebView;
});

test("the app hears the token, and which form it is good for", () => {
  render(<AppCheck form="sign-up" turnstileSiteKey="key-1" />);
  expect(widget.options.action).toBe("sign-up");
  act(() => widget.onSuccess("token-1"));
  expect(told()).toEqual([
    { type: "waiting", form: "sign-up" },
    { type: "token", form: "sign-up", token: "token-1" },
  ]);
});

test("a token that ran out is taken back, and the next one sent", () => {
  render(<AppCheck form="guest-order" turnstileSiteKey="key-1" />);
  act(() => widget.onSuccess("token-1"));
  act(() => widget.onExpire());
  act(() => widget.onSuccess("token-2"));
  expect(told().slice(1)).toEqual([
    { type: "token", form: "guest-order", token: "token-1" },
    { type: "waiting", form: "guest-order" },
    { type: "token", form: "guest-order", token: "token-2" },
  ]);
});

test("a check that fails says so and can be tried again", () => {
  render(<AppCheck form="sign-up" turnstileSiteKey="key-1" />);
  act(() => widget.onError());
  expect(screen.getByRole("alert")).toHaveTextContent(
    "The security check could not load.",
  );
  expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  expect(told().at(-1)).toEqual({ type: "failed", form: "sign-up" });
});

test("a restaurant without the check says that there is none to do", () => {
  render(<AppCheck form="sign-up" />);
  expect(screen.queryByTestId("check")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
  expect(told()).toEqual([{ type: "off", form: "sign-up" }]);
});

test("in an ordinary browser there is nobody to tell", () => {
  delete window.ReactNativeWebView;
  render(<AppCheck form="sign-up" turnstileSiteKey="key-1" />);
  act(() => widget.onSuccess("token-1"));
  expect(postMessage).not.toHaveBeenCalled();
});

test("only the forms that the app has are known", () => {
  expect(isAppForm("sign-up")).toBe(true);
  expect(isAppForm("operator-sign-in")).toBe(false);
  expect(isAppForm("toString")).toBe(false);
});
