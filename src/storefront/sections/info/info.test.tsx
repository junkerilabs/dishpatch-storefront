import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Location } from "@/api/generated/model";
import type { SiteSection } from "@/storefront/site/config";
import type { Review } from "@/storefront/site/reviews";
import {
  detailsFixture,
  locationsFixture,
  reviewsFixture,
  siteFixture,
} from "@/storefront/site/site-fixture";
import {
  FeaturingSection,
  GallerySection,
  LocationsSection,
  LocationsView,
  QuestionsSection,
  ReviewsSection,
  ReviewsView,
  RewardsSection,
  RewardsView,
  StorySection,
} from "./index";

let lines: string[] | undefined;
let reviews: Review[] = [];
const hoursAsked: string[] = [];
vi.mock("@/storefront/site/rewards", () => ({
  getRewardLines: async () => lines,
}));
vi.mock("@/storefront/site/reviews", () => ({
  getReviews: async () => reviews,
}));
vi.mock(
  "@/api/generated/endpoints/public-location-controller/public-location-controller",
  () => ({
    getLocation: async (id: string) => {
      hoursAsked.push(id);
      if (id.endsWith("a2")) throw new Error("no hours");
      return { data: { id } satisfies Location };
    },
  }),
);

const section = (
  type: SiteSection["type"],
  rest: Partial<SiteSection> = {},
): SiteSection => ({ type, enabled: true, items: [], ...rest });
const site = await siteFixture("HIMAL");
const photo = "https://images.example.test/a.jpg";

describe("our story", () => {
  it("shows the owner's heading, words and photo, under its link's id", () => {
    const { container } = render(
      <StorySection
        site={site}
        section={section("STORY", {
          heading: "Three generations",
          text: "It began with one pot.",
          imageUrl: photo,
        })}
      />,
    );
    expect(container.querySelector("section")).toHaveAttribute("id", "story");
    expect(
      screen.getByRole("heading", { level: 2, name: "Three generations" }),
    ).toBeInTheDocument();
    expect(screen.getByText("It began with one pot.")).toBeInTheDocument();
    expect(container.querySelector("img")).toHaveAttribute("src", photo);
  });

  it("has no empty picture when there is no photo, and no link to a page that is not built", () => {
    const { container } = render(
      <StorySection
        site={site}
        section={section("STORY", { text: "Hello." })}
      />,
    );
    expect(container.querySelector(".sf-slot")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("is left off the page when empty", () => {
    const { container } = render(
      <StorySection
        site={site}
        section={section("STORY", { imageUrl: photo })}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the photo gallery", () => {
  it("shows the owner's photos, each with words for a screen reader", () => {
    render(
      <GallerySection
        site={site}
        section={section("GALLERY", {
          items: [
            { imageUrl: photo, title: "The tandoor" },
            { imageUrl: photo },
            { title: "No picture" },
          ],
        })}
      />,
    );
    expect(
      screen.getAllByRole("img").map((img) => img.getAttribute("alt")),
    ).toEqual(["The tandoor", "Photo 2 of 2 from Sample Kitchen"]);
  });

  it("is left off the page with no photos", () => {
    const { container } = render(
      <GallerySection site={site} section={section("GALLERY")} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("rewards", () => {
  it("shows the program's real rates, with no app and no sample balance", () => {
    const { container } = render(
      <RewardsView
        site={site}
        section={section("REWARDS")}
        lines={["Earn 2 points for every $1 you spend."]}
      />,
    );
    expect(container.querySelector("section")).toHaveAttribute("id", "rewards");
    expect(screen.getByText("Sample Kitchen rewards")).toBeInTheDocument();
    expect(
      screen.getByText("Earn 2 points for every $1 you spend."),
    ).toBeInTheDocument();
    expect(container).not.toHaveTextContent(/app|App Store|Google Play/);
    expect(screen.queryByRole("img")).toBeNull();
    // Joining starts on the sign-in page.
    expect(screen.getByRole("link", { name: "Join rewards" })).toHaveAttribute(
      "href",
      "/sign-in?next=%2Faccount%2Frewards",
    );
  });

  it("hides when the program is off, whatever the owner's section says", async () => {
    lines = undefined;
    const { container } = render(
      await RewardsSection({
        site,
        section: section("REWARDS", { heading: "Join today" }),
      }),
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows when the program is on", async () => {
    lines = ["100 points take $5.00 off an order."];
    render(await RewardsSection({ site, section: section("REWARDS") }));
    expect(
      screen.getByText("100 points take $5.00 off an order."),
    ).toBeInTheDocument();
  });
});

describe("guest reviews", () => {
  it("shows each review with its stars, guest and source", () => {
    render(
      <ReviewsView section={section("REVIEWS")} reviews={reviewsFixture} />,
    );
    const [first, , last] = screen.getAllByRole("figure");
    expect(
      within(first).getByRole("img", { name: "5 out of 5 stars" }),
    ).toBeInTheDocument();
    expect(first).toHaveTextContent("Sample Guest · on Google, December 2026");
    expect(within(last).queryByRole("img")).toBeNull();
    expect(last).toHaveTextContent("A guest");
    expect(last).not.toHaveTextContent("·");
  });

  it("is left off the page when the owner has chosen none", async () => {
    reviews = [];
    const { container } = render(
      await ReviewsSection({ site, section: section("REVIEWS") }),
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("never shows words from the design in place of a review", async () => {
    reviews = [];
    const { container } = render(
      await ReviewsSection({
        site,
        section: section("REVIEWS", {
          items: [{ title: "Best ever", text: "Made up" }],
        }),
      }),
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("featuring", () => {
  it("lists the owner's badges", () => {
    render(
      <FeaturingSection
        site={site}
        section={section("FEATURING", {
          items: [{ title: "Halal" }, { text: "no title" }, { title: "Patio" }],
        })}
      />,
    );
    expect(
      screen.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual(["Halal", "Patio"]);
  });

  it("is left off the page with no badges", () => {
    const { container } = render(
      <FeaturingSection site={site} section={section("FEATURING")} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("questions and answers", () => {
  it("shows only the owner's own, the first one open", () => {
    const { container } = render(
      <QuestionsSection
        site={site}
        section={section("QUESTIONS", {
          items: [
            { title: "Do you deliver?", text: "Pickup only." },
            { title: "No answer yet" },
            { title: "Parking?", text: "Behind the building." },
          ],
        })}
      />,
    );
    const all = container.querySelectorAll("details");
    expect(all).toHaveLength(2);
    expect(all[0]).toHaveAttribute("open");
    expect(all[1]).not.toHaveAttribute("open");
    // Nothing is added: no promise the site does not keep.
    expect(container).not.toHaveTextContent(/track|driver/i);
  });

  it("is left off the page with no questions", () => {
    const { container } = render(
      <QuestionsSection site={site} section={section("QUESTIONS")} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("locations and hours", () => {
  const show = (
    details = new Map([[locationsFixture[0].id ?? "", detailsFixture]]),
  ) =>
    render(
      <LocationsView
        site={site}
        section={section("LOCATIONS")}
        details={details}
      />,
    );

  it("shows each location with its address, phone and whether it is open", () => {
    const { container } = show();
    expect(container.querySelector("section")).toHaveAttribute(
      "id",
      "locations",
    );
    const [riverside, midtown] = screen.getAllByRole("listitem");
    expect(
      within(riverside).getByRole("heading", { name: "Riverside" }),
    ).toBeInTheDocument();
    expect(riverside).toHaveTextContent("Open now");
    expect(riverside).toHaveTextContent("12 Sample Street, Springfield");
    expect(
      within(riverside).getByRole("link", { name: "(217) 555-0100" }),
    ).toHaveAttribute("href", "tel:+12175550100");
    expect(riverside).toHaveTextContent("MondayClosed");
    expect(midtown).toHaveTextContent("Closed · opens");
    expect(
      within(midtown)
        .getByRole("link", { name: /Get directions.*Midtown/ })
        .getAttribute("href"),
    ).toMatch(/^https:\/\/.*maps/);
  });

  it("offers ordering only from the location the menu orders from", () => {
    show();
    const order = screen.getAllByRole("link", { name: "Order from here" });
    expect(order).toHaveLength(1);
    expect(order[0]).toHaveAttribute("href", "/menu");
  });

  it("offers the menu there where nobody can order", () => {
    render(
      <LocationsView
        site={{ ...site, ordersOff: true }}
        section={section("LOCATIONS")}
        details={new Map()}
      />,
    );
    expect(screen.queryByRole("link", { name: "Order from here" })).toBeNull();
    expect(screen.getByRole("link", { name: "View the menu" })).toHaveAttribute(
      "href",
      "/menu",
    );
  });

  it("shows a location with nothing but its name", async () => {
    const bare = await siteFixture("HIMAL", {
      locations: [{ id: "x", name: "Pop-up" }],
      details: undefined,
    });
    render(
      <LocationsView
        site={bare}
        section={section("LOCATIONS")}
        details={new Map()}
      />,
    );
    const card = screen.getByRole("listitem");
    expect(card).toHaveTextContent("Pop-up");
    expect(within(card).queryByRole("link", { name: /directions/ })).toBeNull();
    expect(within(card).queryByText(/Monday/)).toBeNull();
  });

  it("is left off the page when there is no location", async () => {
    const none = await siteFixture("HIMAL", { locations: [] });
    const { container } = render(
      <LocationsView
        site={none}
        section={section("LOCATIONS")}
        details={new Map()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("asks for the other locations' hours, and shows a card whose hours fail", async () => {
    hoursAsked.length = 0;
    render(await LocationsSection({ site, section: section("LOCATIONS") }));
    // The visit's location came with the page.
    expect(hoursAsked).toEqual([locationsFixture[1].id]);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });
});
