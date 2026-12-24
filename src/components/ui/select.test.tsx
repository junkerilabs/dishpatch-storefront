import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select";

// `shadcn add select` overwrites select.tsx and undoes both of these.

function Example({ container }: { container?: HTMLElement | null }) {
  return (
    <Select defaultValue="pickup">
      <SelectTrigger aria-label="Order type">
        <SelectValue />
      </SelectTrigger>
      <SelectContent container={container}>
        <SelectItem value="pickup">Pickup</SelectItem>
        <SelectItem value="delivery">Delivery</SelectItem>
      </SelectContent>
    </Select>
  );
}

it("renders its list inside the container it is given", async () => {
  const main = document.createElement("main");
  document.body.append(main);
  render(<Example container={main} />, { container: main });
  await userEvent.click(screen.getByLabelText("Order type"));
  expect(main).toContainElement(
    await screen.findByRole("option", { name: "Delivery" }),
  );
  main.remove();
});

it("puts the arrow inside the select's icon part, without Base UI's own arrow", () => {
  render(<Example />);
  const trigger = screen.getByLabelText("Order type");
  const icons = trigger.querySelectorAll("svg");
  expect(icons).toHaveLength(1);
  expect(icons[0].parentElement).toHaveAttribute("aria-hidden", "true");
  expect(icons[0].parentElement?.tagName).toBe("SPAN");
  expect(trigger).not.toHaveTextContent("▼");
});
