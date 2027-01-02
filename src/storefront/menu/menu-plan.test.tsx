import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Location } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { planKey } from "@/storefront/ordering/order-plan";
import type { SiteSection } from "@/storefront/site/config";
import type { Dish } from "@/storefront/site/dishes";
import { MenuPicks, picksOf } from "./menu-picks";
import { MenuPlan } from "./menu-plan";
import { MenuPromo, menuOffer } from "./menu-promo";

const address = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => address,
  usePathname: () => "/menu",
  useSearchParams: () => new URLSearchParams(address.search),
}));

afterEach(() => {
  vi.useRealTimers();
  sessionStorage.clear();
  address.search = "";
  address.replace.mockReset();
});
const kept = () => JSON.parse(sessionStorage.getItem(planKey("loc")) ?? "{}");

const location: Location = {
  id: "loc",
  timeZone: "America/Chicago",
  acceptsDelivery: true,
  pickupPreparationMinutes: 20,
  deliveryPreparationMinutes: 35,
  scheduledOrders: { enabled: true, daysAhead: 1 },
};

describe("pickup or delivery, and when, above the menu", () => {
  it("shows nothing where there is nothing to choose", () => {
    const { container } = render(
      <MenuPlan location={{ id: "loc", acceptsDelivery: false }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("keeps the choice as the order's plan, with only the backend's times", async () => {
    // Noon at the restaurant: the evening's times are still to come.
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2026-03-14T17:00:00Z"),
    });
    const asked: string[] = [];
    server.use(
      http.get("*/api/v1/locations/loc/order-times", ({ request }) => {
        const query = new URL(request.url).searchParams;
        asked.push(`${query.get("fulfillment")} ${query.get("date")}`);
        return HttpResponse.json({
          times: [`${query.get("date")}T23:30:00Z`],
        });
      }),
    );
    const user = userEvent.setup();
    render(<MenuPlan location={location} />);
    expect(screen.getByRole("radio", { name: "Pickup" })).toBeChecked();
    const time = screen.getByRole("button", {
      name: "Pickup time As soon as possible · 20 min",
    });
    // Nothing is asked for until the guest wants another time.
    expect(asked).toEqual([]);
    await user.click(time);
    const dialog = within(
      await screen.findByRole("dialog", { name: "Pickup time" }),
    );
    expect(dialog.getByRole("grid")).toBeVisible();
    await user.click(
      await dialog.findByRole("button", { name: /^[56]:30 pm$/ }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(asked.every((one) => one.startsWith("PICKUP "))).toBe(true);
    expect(kept().requestedTime).toMatch(/T23:30:00Z$/);
    expect(
      screen.getByRole("button", { name: /^Pickup time Today, [56]:30 pm$/ }),
    ).toBeVisible();

    // Delivery has its own times, so the pickup time is let go.
    await user.click(screen.getByRole("radio", { name: "Delivery" }));
    expect(kept()).toEqual({ fulfillment: "DELIVERY" });
    await user.click(
      screen.getByRole("button", {
        name: "Delivery time As soon as possible · 35 min",
      }),
    );
    await waitFor(() =>
      expect(asked.some((one) => one.startsWith("DELIVERY "))).toBe(true),
    );
  });
});

it("shows a time chosen at checkout, and goes back to as soon as possible", async () => {
  sessionStorage.setItem(
    planKey("loc"),
    JSON.stringify({
      fulfillment: "PICKUP",
      requestedTime: "2099-03-05T18:00:00Z",
    }),
  );
  server.use(
    http.get("*/api/v1/locations/loc/order-times", () =>
      HttpResponse.json({ times: [] }),
    ),
  );
  const user = userEvent.setup();
  render(<MenuPlan location={location} />);
  const time = screen.getByRole("button", {
    name: /^Pickup time .* 12:00 pm$/,
  });
  await user.click(time);
  await user.click(
    await screen.findByRole("button", {
      name: "Order ASAP instead",
    }),
  );
  expect(kept()).toEqual({ fulfillment: "PICKUP" });
  expect(time).toHaveTextContent("As soon as possible · 20 min");
});

describe("the offer above the menu", () => {
  const offer = {
    id: "a1",
    title: "Momo Monday",
    body: "Two plates for less.",
    promoCode: "MOMO18",
    placement: "MENU_PAGE" as const,
    type: "OFFER" as const,
  };

  it("is the highest priority announcement with a code that shows on the menu", () => {
    expect(
      menuOffer([
        { ...offer, id: "home", placement: "HOME_PAGE" },
        { ...offer, id: "plain", promoCode: undefined },
        { ...offer, id: "low", priority: 1 },
        { ...offer, id: "high", priority: 5, placement: "EVERY_PAGE" },
      ])?.id,
    ).toBe("high");
    expect(menuOffer([{ ...offer, promoCode: undefined }])).toBeUndefined();
  });

  it("puts its code on the order", async () => {
    server.use(
      http.get("*/api/v1/locations/loc/announcements", () =>
        HttpResponse.json([offer]),
      ),
    );
    const user = userEvent.setup();
    render(<MenuPromo location={location} />);
    expect(await screen.findByText("Momo Monday")).toBeVisible();
    expect(screen.getByText("Two plates for less.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Apply MOMO18" }));
    expect(kept()).toEqual({ fulfillment: "PICKUP", couponCode: "MOMO18" });
    expect(screen.getByRole("status")).toHaveTextContent("MOMO18 applied");
  });

  it("takes a code from the address, and keeps how the guest gets the order", async () => {
    server.use(
      http.get("*/api/v1/locations/loc/announcements", () =>
        HttpResponse.json([offer]),
      ),
    );
    sessionStorage.setItem(
      planKey("loc"),
      JSON.stringify({ fulfillment: "DELIVERY" }),
    );
    address.search = "coupon=AB12CD34&item=momo";
    address.replace.mockImplementation((to: string) => {
      address.search = to.split("?")[1] ?? "";
    });
    render(<MenuPromo location={location} />);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "AB12CD34 is on your order",
    );
    expect(kept()).toEqual({ fulfillment: "DELIVERY", couponCode: "AB12CD34" });
    expect(address.replace).toHaveBeenCalledExactlyOnceWith("/menu?item=momo", {
      scroll: false,
    });
  });

  it("shows nothing when no offer carries a code", async () => {
    let asked = false;
    server.use(
      http.get("*/api/v1/locations/loc/announcements", () => {
        asked = true;
        return HttpResponse.json([{ ...offer, promoCode: undefined }]);
      }),
    );
    const { container } = render(<MenuPromo location={location} />);
    await waitFor(() => expect(asked).toBe(true));
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the owner's picks above the menu", () => {
  const dish = (id: string, rest: Partial<Dish> = {}): Dish => ({
    id,
    name: `Dish ${id}`,
    price: "$1.00",
    soldOut: false,
    hasChoices: false,
    tags: [],
    groups: [],
    minQuantity: 1,
    maxQuantity: 99,
    ...rest,
  });
  const dishes = ["a", "b", "c", "d", "e"].map((id) => dish(id));
  const section = (ids: string[], heading?: string) =>
    ({
      type: "FEATURED_DISHES",
      heading,
      items: ids.map((menuItemId) => ({ menuItemId })),
    }) as SiteSection;

  it("are the featured dishes on this menu, in order, under the owner's heading", () => {
    expect(
      picksOf([section(["c", "gone", "a", "c"], "House favourites")], dishes),
    ).toEqual({
      heading: "House favourites",
      dishes: [dishes[2], dishes[0]],
    });
    expect(
      picksOf([section(["a", "b", "c", "d", "e"])], dishes)?.dishes,
    ).toHaveLength(4);
    expect(picksOf([section(["a"])], dishes)?.heading).toBe("From the menu");
    expect(picksOf([section(["gone"])], dishes)).toBeUndefined();
    expect(picksOf([], dishes)).toBeUndefined();
  });

  it("each open the dish, or say it is sold out", () => {
    render(
      <MenuPicks
        heading="House favourites"
        dishes={[
          dish("a"),
          dish("b", { hasChoices: true }),
          dish("c", { soldOut: true }),
        ]}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "House favourites" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Dish a: add to your order" }),
    ).toHaveAttribute("href", "/menu?item=a");
    expect(
      screen.getByRole("link", { name: "Dish b: choose options" }),
    ).toBeVisible();
    expect(screen.getByText("Sold out")).toBeVisible();
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });
});
