import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { TicketLine } from "./mark-fields";
import { type Mark, markOf } from "./marks";

const show = (mark: Partial<Mark>) => {
  render(<TicketLine name="Chicken" comment="Comments" mark={markOf(mark)} />);
  return screen.getByRole("region", { name: "Ticket preview" });
};

it("draws the flame and the orange edge for a dish that takes longer", () => {
  const ticket = show({ kitchenSlow: true, kitchenColor: "BLUE" });
  expect(
    within(ticket).getByRole("img", { name: "Takes longer" }),
  ).toBeVisible();
  // The edge is the slow dish's orange, as in the kitchen, not its own blue.
  expect(within(ticket).getByTestId("edge")).toHaveStyle({
    backgroundColor: "#E0701B",
  });
  expect(ticket).toHaveStyle({ backgroundColor: "#FDEEDD" });
});

it("draws one flame where the dish has a flame as its icon too", () => {
  const ticket = show({ kitchenSlow: true, kitchenIcon: "FLAME" });
  expect(ticket.querySelectorAll("svg")).toHaveLength(1);
});

it("draws neither for one that takes as long as most", () => {
  const ticket = show({ kitchenSlow: false, kitchenColor: "BLUE" });
  expect(within(ticket).queryByRole("img")).toBeNull();
  expect(within(ticket).getByTestId("edge")).toHaveStyle({
    backgroundColor: "#1565C0",
  });
  expect(ticket).toHaveStyle({ backgroundColor: "#FFFFFF" });
});
