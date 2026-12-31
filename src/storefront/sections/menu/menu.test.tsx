import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SiteSection } from "@/storefront/site/config";
import type { Dishes } from "@/storefront/site/dishes";
import { dishesFixture, siteFixture } from "@/storefront/site/site-fixture";
import type { Theme } from "@/storefront/theme/schema";
import {
  DishSpotlightsSection,
  DishSpotlightsView,
  FeaturedDishesSection,
  FeaturedDishesView,
  MovingStripSection,
  OfferSection,
} from "./index";

let menu: Dishes | Error = dishesFixture;
const asked: unknown[][] = [];
vi.mock("@/storefront/site/dishes", () => ({
  getDishes: async (...args: unknown[]) => {
    asked.push(args);
    if (menu instanceof Error) throw menu;
    return menu;
  },
}));

const ids = [...dishesFixture.keys()];
const [dumplings, noodles, curry, salad] = ids;
const archived = "00000000-0000-4000-8000-000000000999";
const section = (
  type: SiteSection["type"],
  rest: Partial<SiteSection> = {},
): SiteSection => ({ type, enabled: true, items: [], ...rest });
const picks = (...menuItemIds: string[]) =>
  menuItemIds.map((menuItemId) => ({ menuItemId }));
const site = await siteFixture("HIMAL");
const layout = (featured: Theme["layout"]["featured"]): Theme => ({
  ...site.theme,
  layout: { ...site.theme.layout, featured },
});

describe.each(["square", "round", "tile", "list"] as const)(
  "featured dishes as a %s",
  (featured) => {
    const show = (items = picks(...ids, archived)) =>
      render(
        <FeaturedDishesView
          theme={layout(featured)}
          dishes={dishesFixture}
          section={section("FEATURED_DISHES", {
            heading: "Most ordered",
            items,
          })}
        />,
      );

    it("shows the owner's picks from the live menu, in order, with prices", () => {
      show(picks(noodles, dumplings));
      expect(
        screen.getByRole("heading", { level: 2, name: "Most ordered" }),
      ).toBeInTheDocument();
      expect(
        screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent),
      ).toEqual(["Sample noodles", "Sample dumplings"]);
      expect(screen.getByText("$14.00")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "View menu" })).toHaveAttribute(
        "href",
        "/menu",
      );
    });

    it("leaves out a dish that is archived, and one picked twice", () => {
      show(picks(dumplings, archived, dumplings));
      expect(screen.getAllByRole("listitem")).toHaveLength(1);
    });

    it("says a sold-out dish is sold out, with no way to add it", () => {
      show(picks(curry));
      const dish = screen.getByRole("listitem");
      expect(within(dish).getByText("Sold out")).toBeInTheDocument();
      expect(within(dish).queryByRole("link")).toBeNull();
    });

    it("adds a dish by going to it on the menu", () => {
      show(picks(noodles));
      expect(
        screen.getByRole("link", { name: "Add Sample noodles" }),
      ).toHaveAttribute("href", `/menu?item=${noodles}`);
    });

    it("says a dish with choices needs them made", () => {
      show(picks(dumplings));
      expect(
        screen.getByRole("link", {
          name: "Choose options for Sample dumplings",
        }),
      ).toHaveAttribute("href", `/menu?item=${dumplings}`);
    });

    it("keeps a dish that has no photo", () => {
      const { container } = show(picks(salad, noodles));
      expect(screen.getByText("Sample salad")).toBeInTheDocument();
      expect(container.querySelectorAll("img")).toHaveLength(1);
      expect(container.querySelectorAll(".sf-slot")).toHaveLength(2);
    });

    it("is left off the page when none of its dishes is on the menu", () => {
      const { container } = show(picks(archived));
      expect(container).toBeEmptyDOMElement();
    });
  },
);

describe("dish spotlights", () => {
  const show = (items: SiteSection["items"]) =>
    render(
      <DishSpotlightsView
        theme={site.theme}
        dishes={dishesFixture}
        section={section("DISH_SPOTLIGHTS", { items })}
      />,
    );

  it("uses the owner's words, and the dish's own where there are none", () => {
    show([
      {
        menuItemId: dumplings,
        title: "Folded by hand",
        text: "Every morning.",
      },
      { menuItemId: noodles },
    ]);
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["Folded by hand", "Sample noodles"]);
    expect(screen.getByText("Every morning.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Order now: Sample dumplings" }),
    ).toHaveAttribute("href", `/menu?item=${dumplings}`);
    expect(screen.getByText("$12.50")).toBeInTheDocument();
  });

  it("leads to the menu, not to an order, where nobody can order", () => {
    render(
      <DishSpotlightsView
        theme={site.theme}
        dishes={dishesFixture}
        section={section("DISH_SPOTLIGHTS", {
          items: [{ menuItemId: noodles }],
        })}
        ordersOff
      />,
    );
    expect(screen.getByRole("link")).toHaveTextContent("View the menu");
    expect(screen.getByRole("link")).toHaveAttribute("href", "/menu");
  });

  it("uses the owner's photo before the dish's", () => {
    const { container } = show([
      { menuItemId: noodles, imageUrl: "https://images.example.test/own.jpg" },
    ]);
    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "https://images.example.test/own.jpg",
    );
  });

  it("says sold out, drops an archived dish, and shows one with no photo", () => {
    const { container } = show([
      { menuItemId: curry },
      { menuItemId: archived, title: "Gone" },
      { menuItemId: salad },
    ]);
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.queryByText("Gone")).toBeNull();
    const soldOut = screen.getAllByRole("article")[0];
    expect(within(soldOut).getByText("Sold out")).toBeInTheDocument();
    expect(within(soldOut).queryByRole("link")).toBeNull();
    expect(container.querySelectorAll("img")).toHaveLength(1);
  });

  it("is left off the page with no live dish", () => {
    const { container } = show([{ menuItemId: archived }]);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("loading the menu", () => {
  it("asks for the visit's location, with its currency", async () => {
    asked.length = 0;
    render(
      await FeaturedDishesSection({
        site,
        section: section("FEATURED_DISHES", { items: picks(noodles) }),
      }),
    );
    expect(asked).toEqual([[site.location?.id, site.details?.currency]]);
    expect(screen.getByText("Sample noodles")).toBeInTheDocument();
  });

  it("does not ask when the owner picked no dishes", async () => {
    asked.length = 0;
    expect(
      await FeaturedDishesSection({
        site,
        section: section("FEATURED_DISHES"),
      }),
    ).toBeNull();
    expect(
      await DishSpotlightsSection({
        site,
        section: section("DISH_SPOTLIGHTS"),
      }),
    ).toBeNull();
    expect(asked).toEqual([]);
  });

  it("fails alone when the menu cannot be read", async () => {
    menu = new Error("no menu");
    await expect(
      DishSpotlightsSection({
        site,
        section: section("DISH_SPOTLIGHTS", { items: picks(noodles) }),
      }),
    ).rejects.toThrow("no menu");
    menu = dishesFixture;
  });
});

describe("the offer", () => {
  it("shows its code, and its button carries the code to the menu", () => {
    render(
      <OfferSection
        site={site}
        section={section("OFFER", {
          heading: "Lunch for two",
          text: "Weekdays.",
          couponCode: "LUNCH 2&2",
        })}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Lunch for two" }),
    ).toBeVisible();
    expect(screen.getByText("LUNCH 2&2")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Add to my order" }),
    ).toHaveAttribute("href", "/menu?coupon=LUNCH%202%262");
  });

  it("leads to the menu when it has no code", () => {
    render(
      <OfferSection
        site={site}
        section={section("OFFER", { heading: "Open late on Fridays" })}
      />,
    );
    expect(screen.getByRole("link", { name: "Order now" })).toHaveAttribute(
      "href",
      "/menu",
    );
  });

  it("leads to the menu, not to an order, where nobody can order", () => {
    render(
      <OfferSection
        site={{ ...site, ordersOff: true }}
        section={section("OFFER", { couponCode: "LUNCH" })}
      />,
    );
    expect(screen.getByRole("link")).toHaveTextContent("View the menu");
    expect(screen.getByRole("link")).toHaveAttribute("href", "/menu");
  });

  it("is left off the page with neither a heading nor a code", () => {
    const { container } = render(
      <OfferSection site={site} section={section("OFFER", { text: "Hm." })} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the moving strip", () => {
  const strip = section("MOVING_STRIP", {
    items: [{ title: "Cooked to order" }, { title: "Open late" }],
  });

  it("is read once by a screen reader, and the moving copies never", () => {
    const { container } = render(
      <MovingStripSection site={site} section={strip} />,
    );
    const read = [...container.querySelectorAll("p, span, div")].filter(
      (element) =>
        !element.closest("[aria-hidden]") &&
        element.textContent === "Cooked to order. Open late.",
    );
    expect(read.length).toBeGreaterThan(0);
    const moving = container
      .querySelector(".sf-strip-track")
      ?.closest("[aria-hidden]");
    expect(moving?.textContent).toContain("Cooked to order ✦ Open late ✦ ");
    expect(
      screen.getAllByText(/Cooked to order/, { ignore: "[aria-hidden] *" }),
    ).toHaveLength(1);
  });

  it("can be paused and started again", () => {
    const { container } = render(
      <MovingStripSection site={site} section={strip} />,
    );
    const pause = screen.getByRole("button", { name: "Pause the moving text" });
    expect(pause).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(pause);
    expect(pause).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelector("[data-paused]")).not.toBeNull();
    fireEvent.click(pause);
    expect(container.querySelector("[data-paused]")).toBeNull();
  });

  it("is left off the page with no phrases", () => {
    const { container } = render(
      <MovingStripSection site={site} section={section("MOVING_STRIP")} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
