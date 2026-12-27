import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { FindOrder } from "./find-order";

const sent: unknown[] = [];
const backend = (answer: () => Response) =>
  server.use(
    http.post("*/api/v1/orders/lookup", async ({ request }) => {
      sent.push(await request.json());
      return answer();
    }),
  );
const fill = async (number: string, email: string) => {
  const user = userEvent.setup();
  if (number) await user.type(screen.getByLabelText(/^Order number/), number);
  if (email) await user.type(screen.getByLabelText(/^Email/), email);
  await user.click(screen.getByRole("button", { name: "Find my order" }));
};

it("asks for what is missing before anything is sent, and moves focus there", async () => {
  sent.length = 0;
  backend(() => HttpResponse.json({}));
  render(<FindOrder onFound={vi.fn()} />);
  await fill("", "");
  expect(screen.getByText("Enter your order number.")).toBeVisible();
  expect(screen.getByLabelText(/Order number/)).toHaveFocus();
  await fill("A-200", "not an address");
  expect(
    screen.getByText("Enter the email address you ordered with."),
  ).toBeVisible();
  expect(screen.getByLabelText(/Email/)).toHaveFocus();
  expect(sent).toEqual([]);
});

it("opens the order for the right number and email", async () => {
  sent.length = 0;
  backend(() => HttpResponse.json({ id: "o1", guestToken: "link-1" }));
  const onFound = vi.fn();
  render(<FindOrder onFound={onFound} />);
  await fill("#a-200", " asha@example.test");
  expect(sent).toEqual([{ orderNumber: "a-200", email: "asha@example.test" }]);
  expect(onFound).toHaveBeenCalledWith({ id: "o1", guestToken: "link-1" });
});

it("gives a wrong pair one answer, and says when to try again after too many", async () => {
  backend(() =>
    HttpResponse.json({ code: "ORDER_NOT_FOUND" }, { status: 404 }),
  );
  const onFound = vi.fn();
  render(<FindOrder onFound={onFound} note="The link may be old." />);
  expect(screen.getByText("The link may be old.")).toBeVisible();
  await fill("A-999", "asha@example.test");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "We could not find an order with that number and email. Check both and try again.",
  );
  backend(() =>
    HttpResponse.json(
      { code: "RATE_LIMITED" },
      { status: 429, headers: { "Retry-After": "300" } },
    ),
  );
  await userEvent.click(screen.getByRole("button", { name: "Find my order" }));
  expect(await screen.findByText(/try again in 5 minutes/)).toBeVisible();
  expect(onFound).not.toHaveBeenCalled();
});

it("lets the browser fill the email in, with the right keyboard", () => {
  render(<FindOrder onFound={vi.fn()} />);
  const email = screen.getByLabelText("Email");
  expect(email).toHaveAttribute("autocomplete", "email");
  expect(email).toHaveAttribute("inputmode", "email");
  expect(email).toHaveAttribute("type", "email");
});
