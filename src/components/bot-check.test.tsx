import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BotCheck } from "./bot-check";

vi.mock("@marsidev/react-turnstile", () => ({
  Turnstile: ({ options }: { options: { action: string; size: string } }) => (
    <p>{`${options.action} ${options.size}`}</p>
  ),
}));

const wide = window.innerWidth;
const resize = (width: number) => {
  window.innerWidth = width;
  window.dispatchEvent(new Event("resize"));
};
afterEach(() => resize(wide));

it("takes the small check where the usual one has no room", () => {
  resize(390);
  render(<BotCheck siteKey="key" options={{ action: "reservation" }} />);
  expect(screen.getByText("reservation normal")).toBeVisible();
  act(() => resize(360));
  expect(screen.getByText("reservation compact")).toBeVisible();
});
