import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { ChooseRestaurant, hostIn } from "./choose-restaurant";

const query = "?client_id=abc&state=a%2Fb";
const goTo = vi.fn();
let asked: (string | null)[];
let answer: () => Response;
beforeEach(() => {
  goTo.mockReset();
  vi.stubGlobal("location", {
    ...window.location,
    origin: window.location.origin,
    search: query,
    assign: goTo,
  });
  asked = [];
  answer = () => HttpResponse.json({ name: "Momo House" });
  server.use(
    http.get("*/api/v1/restaurant-lookup", ({ request }) => {
      asked.push(new URL(request.url).searchParams.get("address"));
      return answer();
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const enter = async (address: string) => {
  render(
    <Providers>
      <ChooseRestaurant />
    </Providers>,
  );
  const field = screen.getByLabelText("Your restaurant’s website");
  if (address) await userEvent.type(field, address);
  await userEvent.click(screen.getByRole("button", { name: "Continue" }));
};

it.each([
  ["momo.example", "momo.example"],
  ["  https://www.Momo.example/menu?x=1 ", "www.momo.example"],
  ["http://demo.localhost:3000/admin", "demo.localhost:3000"],
  ["momo", undefined],
  ["", undefined],
  ["momo house.example", undefined],
  ["https://momo.example@evil.example", undefined],
  ["javascript:alert(1)", undefined],
])("reads %j as the host %j", (typed, host) => {
  expect(hostIn(typed)).toBe(host);
});

describe("which restaurant", () => {
  it("passes the request on to the restaurant's own site as it came", async () => {
    await enter("https://momo.example/menu");
    await waitFor(() =>
      expect(goTo).toHaveBeenCalledExactlyOnceWith(
        `https://momo.example/admin/connect${query}`,
      ),
    );
    expect(asked).toEqual(["momo.example"]);
  });

  it("knows a restaurant on this computer by its name", async () => {
    await enter("demo.localhost:3000");
    await waitFor(() =>
      expect(goTo).toHaveBeenCalledWith(
        `http://demo.localhost:3000/admin/connect${query}`,
      ),
    );
    expect(asked).toEqual(["demo"]);
  });

  it("goes nowhere without a whole address", async () => {
    await enter("momo");
    expect(
      screen.getByText("Enter the whole address, such as example.com."),
    ).toBeVisible();
    expect(asked).toEqual([]);
    expect(goTo).not.toHaveBeenCalled();
  });

  it.each([
    [404, "TENANT_NOT_FOUND", /^No restaurant is at this address\./],
    [403, "TENANT_SUSPENDED", /site is paused right now/],
    [500, "INTERNAL_ERROR", "The restaurant could not be looked up"],
  ])("goes nowhere on %i %s", async (status, code, words) => {
    answer = () =>
      HttpResponse.json(
        { code, status },
        { status, headers: { "Content-Type": "application/problem+json" } },
      );
    await enter("momo.example");
    expect(await screen.findByText(words)).toBeVisible();
    expect(goTo).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  });
});
