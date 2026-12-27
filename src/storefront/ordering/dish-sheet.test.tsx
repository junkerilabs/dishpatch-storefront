import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import type { Dish, OptionGroup } from "@/storefront/site/dishes";
import type { NewLine } from "./cart-store";
import { DishSheet } from "./dish-sheet";
import { missing, rule, toggled } from "./option-rules";

const curry: OptionGroup = {
  id: "curry",
  name: "Curry",
  min: 1,
  max: 1,
  choices: [
    { id: "paneer", name: "Paneer", soldOut: false },
    { id: "mushroom", name: "Mushroom", soldOut: false },
    { id: "jackfruit", name: "Jackfruit", soldOut: true },
  ],
};
const extras: OptionGroup = {
  id: "extras",
  name: "Extras",
  min: 0,
  max: 2,
  choices: [
    { id: "roti", name: "Extra roti", price: "+$2.00", soldOut: false },
    { id: "pickle", name: "Pickle", soldOut: false },
    { id: "raita", name: "Raita", price: "+$1.50", soldOut: false },
  ],
};
const thali: Dish = {
  id: "thali",
  name: "Thali plate",
  description: "Rice, dal and a curry.",
  price: "$15.00",
  soldOut: false,
  hasChoices: true,
  tags: [],
  groups: [curry, extras],
  minQuantity: 1,
  maxQuantity: 3,
};

describe("the rules of a group", () => {
  it("says its rule in words", () => {
    expect(rule(curry)).toBe("Choose 1");
    expect(rule(extras)).toBe("Choose up to 2");
    expect(rule({ ...extras, min: 1, max: 3 })).toBe("Choose 1 to 3");
  });

  it("says what is missing", () => {
    expect(missing(curry, [])).toBe("Choose one");
    expect(missing(curry, ["paneer"])).toBeUndefined();
    expect(missing(extras, [])).toBeUndefined();
    expect(missing({ ...extras, min: 2 }, ["roti"])).toBe("Choose 1 more");
  });

  it("swaps the choice in a group that takes one", () => {
    expect(toggled(curry, ["paneer", "roti"], "mushroom")).toEqual([
      "roti",
      "mushroom",
    ]);
  });

  it("stops at the largest number of choices, and lets one be taken off", () => {
    expect(toggled(extras, ["roti", "pickle"], "raita")).toEqual([
      "roti",
      "pickle",
    ]);
    expect(toggled(extras, ["roti", "pickle"], "roti")).toEqual(["pickle"]);
  });

  it("never picks a sold-out choice", () => {
    expect(toggled(curry, [], "jackfruit")).toEqual([]);
  });
});

function show(props: Partial<Parameters<typeof DishSheet>[0]> = {}) {
  const asked: unknown[] = [];
  server.use(
    http.post("*/api/v1/locations/loc/cart-check", async ({ request }) => {
      const body = (await request.json()) as {
        lines: { choiceIds: string[]; quantity: number }[];
      };
      asked.push(body);
      const [{ choiceIds, quantity }] = body.lines;
      // A figure no sum in the page could produce.
      const amount = `${quantity}${choiceIds.length}7.31`;
      return HttpResponse.json({
        lines: [{ lineTotal: { amount, currency: "USD" } }],
      });
    }),
  );
  const done = vi.fn<(line: NewLine) => void>();
  const close = vi.fn();
  render(
    <Providers>
      <DishSheet
        dish={thali}
        locationId="loc"
        onDone={done}
        onClose={close}
        {...props}
      />
    </Providers>,
  );
  return { done, close, asked, user: userEvent.setup() };
}
const addButton = () => screen.getByRole("button", { name: /Add to order/ });

describe("the dish sheet", () => {
  it("shows the dish, its groups and whether each is required", () => {
    show();
    const sheet = screen.getByRole("dialog", { name: "Thali plate" });
    expect(within(sheet).getByText("$15.00")).toBeInTheDocument();
    const required = within(sheet).getByRole("group", { name: /Curry/ });
    expect(required).toHaveTextContent("Required");
    expect(within(required).getAllByRole("radio")).toHaveLength(3);
    const optional = within(sheet).getByRole("group", { name: /Extras/ });
    expect(optional).toHaveTextContent("Optional");
    expect(optional).toHaveTextContent("Extra roti+$2.00");
  });

  it("says what is missing when the guest tries to add, and adds nothing", async () => {
    const { done, user, asked } = show();
    await user.click(addButton());
    expect(done).not.toHaveBeenCalled();
    expect(screen.getByText("Choose one")).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Still to choose: Curry.",
    );
    expect(screen.getByRole("radio", { name: "Paneer" })).toHaveFocus();
    // No price is asked for until the choices are complete.
    expect(asked).toEqual([]);
    expect(addButton()).not.toHaveTextContent("$");
  });

  it("cannot pick a sold-out choice", async () => {
    const { user } = show();
    const soldOut = screen.getByRole("radio", { name: /Jackfruit/ });
    expect(soldOut).toBeDisabled();
    expect(soldOut.closest("label")).toHaveTextContent("Sold out");
    await user.click(soldOut);
    expect(soldOut).not.toBeChecked();
  });

  it("stops at the group's largest number of choices", async () => {
    const { user } = show();
    await user.click(screen.getByRole("checkbox", { name: /Extra roti/ }));
    await user.click(screen.getByRole("checkbox", { name: "Pickle" }));
    expect(screen.getByRole("checkbox", { name: /Raita/ })).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "Pickle" }));
    expect(screen.getByRole("checkbox", { name: /Raita/ })).toBeEnabled();
  });

  it("shows the server's price for the picks, with no sum in the page", async () => {
    const { user, asked } = show();
    await user.click(screen.getByRole("radio", { name: "Paneer" }));
    expect(await screen.findByText("$117.31")).toBeVisible();
    await user.click(screen.getByRole("checkbox", { name: /Extra roti/ }));
    await user.click(screen.getByRole("button", { name: "One more" }));
    expect(await screen.findByText("$227.31")).toBeVisible();
    expect(asked.at(-1)).toEqual({
      fulfillment: "PICKUP",
      lines: [{ itemId: "thali", choiceIds: ["paneer", "roti"], quantity: 2 }],
    });
  });

  it("adds the dish with its choices, quantity and note", async () => {
    const { done, user } = show();
    await user.click(screen.getByRole("radio", { name: "Mushroom" }));
    await user.click(screen.getByRole("checkbox", { name: "Pickle" }));
    await user.type(
      screen.getByLabelText("Note for the kitchen"),
      " No onions ",
    );
    await user.click(screen.getByRole("button", { name: "One more" }));
    await user.click(addButton());
    expect(done).toHaveBeenCalledWith({
      itemId: "thali",
      choiceIds: ["mushroom", "pickle"],
      quantity: 2,
      note: "No onions",
    });
  });

  it("keeps the quantity inside the dish's limits", async () => {
    const { user } = show();
    expect(screen.getByRole("button", { name: "One fewer" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "One more" }));
    await user.click(screen.getByRole("button", { name: "One more" }));
    expect(screen.getByRole("button", { name: "One more" })).toBeDisabled();
  });

  it("opens on a cart line's own choices to change it, dropping a choice now sold out", async () => {
    const { done, user } = show({
      line: {
        key: "k",
        itemId: "thali",
        choiceIds: ["paneer", "raita", "jackfruit"],
        quantity: 2,
        note: "Mild",
      },
    });
    expect(screen.getByRole("radio", { name: "Paneer" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Raita/ })).toBeChecked();
    expect(screen.getByLabelText("Note for the kitchen")).toHaveValue("Mild");
    await user.click(screen.getByRole("button", { name: /Update order/ }));
    expect(done).toHaveBeenCalledWith({
      itemId: "thali",
      choiceIds: ["paneer", "raita"],
      quantity: 2,
      note: "Mild",
    });
  });

  it("closes from its Close button", async () => {
    const { close, user } = show();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(close).toHaveBeenCalled();
  });
});

it("with nothing to order, the pop-up shows the reason in place of the add button", () => {
  show({ closed: <p>This location is not taking online orders right now.</p> });
  expect(
    screen.getByText("This location is not taking online orders right now."),
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: /Add to order/ })).toBeNull();
  // The dish can still be read.
  expect(screen.getByRole("dialog")).toHaveTextContent(thali.name);
});
