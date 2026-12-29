import { act, render, screen } from "@testing-library/react";
import { createRef, type Ref, useImperativeHandle } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useBotCheck } from "./use-bot-check";

type Widget = {
  siteKey: string;
  options: { action: string; size: string };
  scriptOptions: { onError: () => void };
  onWidgetLoad: () => void;
  onBeforeInteractive: () => void;
  onSuccess: (token: string) => void;
  onExpire: () => void;
  onError: () => void;
  onUnsupported: () => void;
};
let widget: Widget;
const reset = vi.fn();
// Cloudflare's widget, driven by hand: the test says what it reports.
vi.mock("@marsidev/react-turnstile", () => ({
  Turnstile: ({ ref, ...props }: Widget & { ref: Ref<unknown> }) => {
    widget = props;
    useImperativeHandle(ref, () => ({ reset }));
    return <div data-testid="check" />;
  },
}));

const bot = createRef<ReturnType<typeof useBotCheck>>();
function Form({ siteKey }: { siteKey?: string }) {
  const check = useBotCheck(siteKey, "sign-in");
  useImperativeHandle(bot, () => check);
  return check.check;
}
const now = () => ({
  token: bot.current?.token,
  waiting: bot.current?.waiting,
  missing: bot.current?.missing,
});
const nothing = { token: undefined, waiting: false, missing: true };
const waiting = { token: undefined, waiting: true, missing: false };

beforeEach(() => {
  vi.useFakeTimers();
  reset.mockReset();
  window.innerWidth = 1024;
});
afterEach(() => {
  vi.useRealTimers();
});

test("without a key there is no check, and nothing to wait for", () => {
  render(<Form />);
  expect(screen.queryByTestId("check")).toBeNull();
  expect(now()).toEqual(nothing);
});

test("the form waits for the token, which is tied to the form", () => {
  render(<Form siteKey="key-1" />);
  expect(widget).toMatchObject({
    siteKey: "key-1",
    options: { action: "sign-in", size: "normal" },
  });
  expect(now()).toEqual(waiting);
  act(() => widget.onSuccess("t-1"));
  expect(now()).toEqual({ token: "t-1", waiting: false, missing: false });
});

test("after a try the token is gone and the check starts again", () => {
  render(<Form siteKey="key-1" />);
  act(() => {
    widget.onWidgetLoad();
    widget.onSuccess("t-1");
  });
  act(() => bot.current?.renew());
  expect(reset).toHaveBeenCalledOnce();
  expect(now()).toEqual(waiting);
  act(() => widget.onSuccess("t-2"));
  expect(now().token).toBe("t-2");
});

test("a token whose time ran out is not sent, and the next one is waited for", () => {
  render(<Form siteKey="key-1" />);
  act(() => widget.onSuccess("t-1"));
  act(() => widget.onExpire());
  expect(now()).toEqual(waiting);
});

test.each([
  ["its script is blocked", () => widget.scriptOptions.onError()],
  ["it reports a fault", () => widget.onError()],
  ["the browser is not supported", () => widget.onUnsupported()],
  ["it never answers", () => vi.advanceTimersByTime(10_000)],
])("the form can still be sent when %s", (_name, fault) => {
  render(<Form siteKey="key-1" />);
  act(fault);
  expect(now()).toEqual(nothing);
  // With nothing on the page to start again, the next try waits for nothing.
  act(() => bot.current?.renew());
  expect(reset).not.toHaveBeenCalled();
  expect(now()).toEqual(nothing);
  // It got through after all.
  act(() => widget.onSuccess("t-1"));
  expect(now()).toEqual({ token: "t-1", waiting: false, missing: false });
});

test("someone who is asked to do something may take their time", () => {
  render(<Form siteKey="key-1" />);
  act(() => widget.onBeforeInteractive());
  act(() => vi.advanceTimersByTime(60_000));
  expect(now()).toEqual(waiting);
});

test("on a narrow phone the check takes its small shape", () => {
  window.innerWidth = 360;
  render(<Form siteKey="key-1" />);
  expect(widget.options.size).toBe("compact");
  act(() => {
    window.innerWidth = 800;
    window.dispatchEvent(new Event("resize"));
  });
  expect(widget.options.size).toBe("normal");
});
