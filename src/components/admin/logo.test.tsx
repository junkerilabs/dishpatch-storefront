import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { platformWordmark } from "@/lib/platform";
import { Logo } from "./logo";

it("the logo spells the platform's name", () => {
  const { container } = render(<Logo />);
  expect(container).toHaveTextContent(platformWordmark);
  expect(container).toHaveTextContent("coneeko");
});
