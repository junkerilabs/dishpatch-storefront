import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { expect, test } from "vitest";
import { server } from "@/api/mock-server";
import { Addresses, addressLines } from "./addresses";

const home = {
  id: "a1",
  label: "Home",
  line1: "12 Hill Road",
  city: "Denver",
  region: "CO",
  postalCode: "80202",
  countryCode: "US",
  isDefault: true,
};

test("an address reads as a person would write it", () => {
  expect(addressLines({ ...home, line2: "Apt 4" })).toEqual([
    "12 Hill Road, Apt 4",
    "Denver, CO, 80202",
  ]);
});

test("a new address is sent with the restaurant's country and no empty fields", async () => {
  let sent: unknown;
  let saved: object[] = [];
  server.use(
    http.get("*/api/v1/me/addresses", () =>
      HttpResponse.json({ content: saved }),
    ),
    http.post("*/api/v1/me/addresses", async ({ request }) => {
      sent = await request.json();
      saved = [{ ...home, isDefault: false }];
      return HttpResponse.json(saved[0], { status: 201 });
    }),
  );
  render(<Addresses countryCode="US" />);
  await screen.findByText(/No saved addresses yet/);
  await userEvent.click(screen.getByRole("button", { name: "Add an address" }));
  const form = screen.getByRole("form", { name: "Add an address" });
  await userEvent.type(within(form).getByLabelText(/Name for this/), "Home");
  await userEvent.type(
    within(form).getByLabelText("Street address"),
    "12 Hill Road",
  );
  await userEvent.type(within(form).getByLabelText("City"), "Denver");
  await userEvent.type(within(form).getByLabelText("State or region"), "CO");
  await userEvent.type(within(form).getByLabelText("Postal code"), "80202");
  await userEvent.click(screen.getByRole("button", { name: "Save address" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Address added.");
  expect(sent).toEqual({
    label: "Home",
    line1: "12 Hill Road",
    city: "Denver",
    region: "CO",
    postalCode: "80202",
    countryCode: "US",
    isDefault: false,
  });
  expect(screen.getByText("12 Hill Road")).toBeInTheDocument();
});

test("an address changed somewhere else is shown again, not overwritten", async () => {
  let version = 1;
  let street = "12 Hill Road";
  const sentWith: (string | null)[] = [];
  server.use(
    http.get("*/api/v1/me/addresses", () =>
      HttpResponse.json({ content: [{ ...home, line1: street }] }),
    ),
    http.get("*/api/v1/me/addresses/a1", () =>
      HttpResponse.json(
        { ...home, line1: street },
        { headers: { ETag: `"${version}"` } },
      ),
    ),
    http.put("*/api/v1/me/addresses/a1", ({ request }) => {
      sentWith.push(request.headers.get("If-Match"));
      if (request.headers.get("If-Match") !== `"${version}"`)
        return HttpResponse.json(
          { code: "PRECONDITION_FAILED", status: 412 },
          { status: 412 },
        );
      return HttpResponse.json(home);
    }),
  );
  render(<Addresses countryCode="US" />);
  await userEvent.click(
    await screen.findByRole("button", { name: /^Edit\s*Home$/ }),
  );
  const form = await screen.findByRole("form", { name: "Edit address" });
  // Another device changes it while the form is open.
  version = 2;
  street = "40 Lake Street";
  await userEvent.click(
    within(form).getByRole("button", { name: "Save address" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    /changed somewhere else/,
  );
  // The form now holds the latest, and saving it again goes through.
  const again = await screen.findByRole("form", { name: "Edit address" });
  expect(within(again).getByLabelText("Street address")).toHaveValue(
    "40 Lake Street",
  );
  await userEvent.click(
    within(again).getByRole("button", { name: "Save address" }),
  );
  expect(await screen.findByRole("status")).toHaveTextContent("Address saved.");
  expect(sentWith).toEqual(['"1"', '"2"']);
});

test("a customer whose email is not confirmed is told why there is no form", async () => {
  server.use(
    http.get("*/api/v1/me/addresses", () =>
      HttpResponse.json(
        { code: "EMAIL_NOT_VERIFIED", status: 403 },
        { status: 403 },
      ),
    ),
  );
  render(<Addresses countryCode="US" />);
  expect(
    await screen.findByText(/Confirm your email address to save addresses/),
  ).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Add an address/ })).toBeNull();
});
