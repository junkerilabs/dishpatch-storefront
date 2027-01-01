import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import type { SavedCardResponse } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { cardExpiry, cardName, cardsOf, SavedCards } from "./saved-cards";

const visa: SavedCardResponse = {
  id: "pm_1",
  brand: "visa",
  last4: "4242",
  expMonth: 8,
  expYear: 2099,
};
const downtown = { id: "loc-1", name: "Downtown" };
const harbor = { id: "loc-2", name: "Harbor" };
const one = [downtown];
const two = [downtown, harbor];

const refusal = (status: number, code: string) =>
  HttpResponse.json({ status, code, title: code }, { status });
/** The cards Stripe keeps for each location, and the answer to a removal. */
function backend(
  kept: Record<string, SavedCardResponse[] | (() => Response)>,
  remove?: () => Response,
) {
  const removed: string[] = [];
  server.use(
    http.get("*/api/v1/locations/:id/saved-cards", ({ params }) => {
      const cards = kept[String(params.id)] ?? [];
      return typeof cards === "function" ? cards() : HttpResponse.json(cards);
    }),
    http.delete("*/api/v1/locations/:id/saved-cards/:card", ({ params }) => {
      removed.push(`${params.id} ${params.card}`);
      if (remove) return remove();
      const cards = kept[String(params.id)];
      if (Array.isArray(cards))
        kept[String(params.id)] = cards.filter(({ id }) => id !== params.card);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return removed;
}

describe("saved cards on the account page", () => {
  it("names a card by what its owner knows it by", () => {
    expect(cardName(visa)).toBe("Visa ending 4242");
    expect(cardName({ brand: "new-brand", last4: "1" })).toBe("Card ending 1");
    const at = (date: string) =>
      cardExpiry({ expMonth: 8, expYear: 2028 }, new Date(date));
    // Good to the end of the month printed on it.
    expect(at("2028-08-31T12:00:00")).toBe("Expires 08/28");
    expect(at("2028-09-01T12:00:00")).toBe("Expired 08/28");
    expect(cardExpiry({})).toBeUndefined();
  });

  it("shows a card once when two locations share an account", () => {
    expect(
      cardsOf([
        { place: downtown, cards: [visa] },
        { place: harbor, cards: [visa, { last4: "no id" }] },
      ]),
    ).toEqual([{ ...visa, places: [downtown, harbor] }]);
  });

  it("removes a card where it is kept", async () => {
    const removed = backend({ "loc-1": [visa] });
    render(<SavedCards locations={one} />);
    const panel = await screen.findByRole("region", {
      name: "Payment methods",
    });
    expect(within(panel).getByText("Expires 08/99")).toBeVisible();
    // With one location its name says nothing.
    expect(within(panel).queryByText(/Saved at/)).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: /Remove ?Visa ending 4242/ }),
    );
    expect(await screen.findByText("Card removed.")).toBeVisible();
    expect(await screen.findByText(/No saved cards yet/)).toBeVisible();
    expect(removed).toEqual(["loc-1 pm_1"]);
  });

  it("says where a card works when several locations take cards", async () => {
    backend({ "loc-1": [visa], "loc-2": [] });
    render(<SavedCards locations={two} />);
    expect(await screen.findByText("Saved at Downtown")).toBeVisible();
  });

  it("is not there when no location takes cards", async () => {
    let asked = 0;
    backend({
      "loc-1": () => {
        asked += 1;
        return refusal(409, "PAYMENTS_NOT_CONFIGURED");
      },
    });
    render(<SavedCards locations={one} />);
    await waitFor(() => expect(asked).toBe(1));
    expect(screen.queryByRole("region")).toBeNull();
  });

  it.each([
    [403, "EMAIL_NOT_VERIFIED", /Confirm your email address to save cards/],
    [502, "PAYMENT_PROVIDER_FAILED", /We could not read your saved cards/],
  ])("says what to do after %i %s", async (status, code, words) => {
    backend({ "loc-1": () => refusal(status, code) });
    render(<SavedCards locations={one} />);
    expect(await screen.findByText(words)).toBeVisible();
  });

  it("keeps the card and says so when it could not be removed", async () => {
    backend({ "loc-1": [visa] }, () => refusal(502, "PAYMENT_PROVIDER_FAILED"));
    render(<SavedCards locations={one} />);
    await userEvent.click(
      await screen.findByRole("button", { name: /Remove/ }),
    );
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.getByText("Expires 08/99")).toBeVisible();
  });
});
