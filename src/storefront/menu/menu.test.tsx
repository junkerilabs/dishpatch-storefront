import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { SiteMenu } from "@/api/generated/model/siteMenu";
import type { Dish, DishCategory } from "@/storefront/site/dishes";
import { menus } from "@/storefront/site/options";
import { locationsFixture, siteFixture } from "@/storefront/site/site-fixture";
import { MenuBrowser } from "./menu-browser";
import { MenuPage } from "./menu-page";
import { searchMenu } from "./search";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: () => {} }),
  usePathname: () => "/menu",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/api/session", () => ({
  useSession: () => ({ status: "signedOut", ended: false }),
  restoreSession: async () => {},
}));

const dish = (id: string, name: string, rest: Partial<Dish> = {}): Dish => ({
  id,
  name,
  price: "$10.00",
  soldOut: false,
  hasChoices: false,
  tags: [],
  groups: [],
  minQuantity: 1,
  maxQuantity: 99,
  ...rest,
});
const categories: DishCategory[] = [
  {
    id: "starters",
    name: "Starters",
    description: "To share",
    dishes: [
      dish("momo", "Chicken momo", { tags: ["Spicy"], hasChoices: true }),
      dish("soup", "Crème soup", { tags: ["Vegan", "Gluten free"] }),
    ],
  },
  {
    id: "mains",
    name: "Mains",
    dishes: [
      dish("thukpa", "Thukpa", { soldOut: true }),
      dish("curry", "Vegetable curry", {
        description: "With rice",
        imageUrl: "https://images.example.test/curry.jpg",
      }),
    ],
  },
];
const names = (found: DishCategory[]) =>
  found.flatMap((category) => category.dishes.map((d) => d.name));

describe("searching the menu", () => {
  it("covers names and labels, whatever the capitals or accents", () => {
    expect(names(searchMenu(categories, "MOMO"))).toEqual(["Chicken momo"]);
    expect(names(searchMenu(categories, "vegan"))).toEqual(["Crème soup"]);
    expect(names(searchMenu(categories, "creme"))).toEqual(["Crème soup"]);
  });

  it("needs every word, in any order", () => {
    expect(names(searchMenu(categories, "free gluten soup"))).toEqual([
      "Crème soup",
    ]);
    expect(searchMenu(categories, "momo vegan")).toEqual([]);
  });

  it("keeps dishes in their categories and drops empty ones", () => {
    expect(searchMenu(categories, "curry").map((c) => c.name)).toEqual([
      "Mains",
    ]);
  });

  it("gives the whole menu back for an empty search", () => {
    expect(searchMenu(categories, "   ")).toBe(categories);
  });
});

describe("the menu", () => {
  it("lists every category and dish, with description, labels and price", () => {
    render(<MenuBrowser categories={categories} />);
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["Starters", "Mains"]);
    const soup = screen.getByRole("heading", { name: "Crème soup" })
      .parentElement as HTMLElement;
    expect(within(soup).getByText("Vegan")).toBeInTheDocument();
    expect(within(soup).getByText("$10.00")).toBeInTheDocument();
    expect(screen.getByText("With rice")).toBeInTheDocument();
    const bar = screen.getByRole("navigation", { name: "Menu categories" });
    expect(within(bar).getByRole("link", { name: "Mains" })).toHaveAttribute(
      "href",
      "#menu-mains",
    );
    expect(within(bar).getByRole("link", { name: "Starters" })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  it("adds a dish by its own address", () => {
    render(<MenuBrowser categories={categories} />);
    expect(
      screen.getByRole("link", { name: "Add Vegetable curry" }),
    ).toHaveAttribute("href", "/menu?item=curry");
    expect(
      screen.getByRole("link", { name: "Choose options for Chicken momo" }),
    ).toHaveAttribute("href", "/menu?item=momo");
  });

  it("cannot add a sold-out dish, and says so to a screen reader", () => {
    render(<MenuBrowser categories={categories} />);
    const soldOut = screen.getByRole("button", { name: "Sold out: Thukpa" });
    expect(soldOut).toHaveAttribute("aria-disabled", "true");
    expect(soldOut).toHaveTextContent("Sold out");
    expect(screen.queryByRole("link", { name: /Thukpa/ })).toBeNull();
  });

  it("shows only what matches a search, and says how many", async () => {
    const user = userEvent.setup();
    render(<MenuBrowser categories={categories} />);
    await user.type(
      screen.getByRole("searchbox", { name: "Search the menu" }),
      "vegan",
    );
    expect(
      screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent),
    ).toEqual(["Crème soup"]);
    expect(screen.getByRole("status")).toHaveTextContent("1 dish matches.");
    expect(
      screen.queryByRole("navigation", { name: "Menu categories" }),
    ).toBeNull();
  });

  it("offers a way back when nothing matches", async () => {
    const user = userEvent.setup();
    render(<MenuBrowser categories={categories} />);
    const search = screen.getByRole("searchbox", { name: "Search the menu" });
    await user.type(search, "pizza");
    expect(
      screen.getByText(/Nothing on the menu matches “pizza”/),
    ).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("No dishes match.");
    await user.click(
      screen.getByRole("button", { name: "Show the whole menu" }),
    );
    expect(search).toHaveValue("");
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(4);
  });

  it("draws 200 dishes", () => {
    const many: DishCategory[] = Array.from({ length: 10 }, (_, c) => ({
      id: `c${c}`,
      name: `Category ${c}`,
      dishes: Array.from({ length: 20 }, (_, d) =>
        dish(`d${c}-${d}`, `Dish ${c}-${d}`),
      ),
    }));
    render(<MenuBrowser categories={many} />);
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(200);
  });
});

describe("the menu page", () => {
  it("names the restaurant and the location, and says it is open", async () => {
    render(
      <MenuPage site={await siteFixture("MARQUEE")} categories={categories} />,
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Sample Kitchen menu" }),
    ).toBeInTheDocument();
    const main = screen.getByRole("main");
    expect(main).toHaveTextContent("Riverside · 12 Sample Street, Springfield");
    expect(main).toHaveTextContent("Open now");
    expect(main).not.toHaveTextContent("We're closed right now");
    expect(
      within(
        screen.getByRole("complementary", { name: "Your order" }),
      ).getByText(/Your order is empty/),
    ).toBeInTheDocument();
  });

  it("stays readable when the location is closed, and says when it opens", async () => {
    const site = await siteFixture("HIMAL", {
      locations: [
        {
          ...locationsFixture[0],
          openNow: false,
          nextOpening: "2026-12-24T17:00:00Z",
        },
      ],
    });
    render(<MenuPage site={site} categories={categories} />);
    const main = screen.getByRole("main");
    expect(main).toHaveTextContent("Closed · opens Thursday 11 am");
    expect(main).toHaveTextContent(
      "We're closed right now. You can still browse the menu.",
    );
    expect(
      screen.getByRole("link", { name: "Add Vegetable curry" }),
    ).toBeVisible();
  });

  it("says that no order can be placed while online orders are switched off", async () => {
    const site = await siteFixture("HIMAL", {
      locations: [
        { ...locationsFixture[0], openNow: false, nextOpening: undefined },
      ],
      details: {
        ...locationsFixture[0],
        acceptsPickup: true,
        acceptsDelivery: true,
        openNow: false,
        nextOpening: undefined,
        scheduledOrders: { enabled: true, daysAhead: 1 },
      },
    });
    render(
      <MenuPage site={{ ...site, ordersOff: true }} categories={categories} />,
    );
    const main = screen.getByRole("main");
    expect(main).toHaveTextContent(
      "This location isn't taking online orders right now",
    );
    // One message, not two.
    expect(main).not.toHaveTextContent("We're closed right now");
    // Nothing to choose for an order that cannot be placed.
    expect(
      screen.queryByRole("group", { name: "Pickup or delivery" }),
    ).toBeNull();
    expect(screen.queryByRole("combobox", { name: /time/ })).toBeNull();
  });

  it("still offers pickup, delivery and times while it is only closed", async () => {
    const site = await siteFixture("HIMAL", {
      locations: [
        {
          ...locationsFixture[0],
          openNow: false,
          nextOpening: "2026-12-24T17:00:00Z",
        },
      ],
      details: {
        ...locationsFixture[0],
        acceptsPickup: true,
        acceptsDelivery: true,
        scheduledOrders: { enabled: true, daysAhead: 1 },
      },
    });
    render(<MenuPage site={site} categories={categories} />);
    expect(
      screen.getByRole("group", { name: "Pickup or delivery" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: /^Pickup time/ })).toBeVisible();
  });

  it("says so when there is no menu yet", async () => {
    render(<MenuPage site={await siteFixture("HIMAL")} categories={[]} />);
    expect(screen.getByText(/menu isn't available yet/)).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });
});

describe("the menu's layouts", () => {
  const page = async (
    theme: Parameters<typeof siteFixture>[0],
    menu?: SiteMenu,
  ) => {
    const site = await siteFixture(theme);
    const look = { ...site.config.look, menu };
    return render(
      <MenuPage
        site={{ ...site, config: { ...site.config, look } }}
        categories={categories}
      />,
    );
  };
  const layout = (container: HTMLElement) =>
    container.querySelector("[data-menu-layout]");
  const cartColumn = () =>
    screen.queryByRole("complementary", { name: "Your order" });

  it.each([
    ["MARQUEE", "CARDS_WITH_CART"],
    ["STACK", "PHOTO_GRID"],
    ["CORNER", "SIDE_CATEGORIES"],
    ["TABLE", "PRINTED_MENU"],
  ] as const)(
    "draws %s the way its theme does when the design names no layout",
    async (theme, menu) => {
      const { container } = await page(theme);
      expect(layout(container)).toHaveAttribute("data-menu-layout", menu);
    },
  );

  it("draws the layout the design names, whatever the theme", async () => {
    const { container } = await page("MARQUEE", "PRINTED_MENU");
    expect(layout(container)).toHaveAttribute(
      "data-menu-layout",
      "PRINTED_MENU",
    );
  });

  it.each([
    ["CARDS_WITH_CART", true],
    ["SIDE_CATEGORIES", true],
    ["PHOTO_GRID", false],
    ["PRINTED_MENU", false],
  ] as const)(
    "%s keeps the order beside the menu: %s",
    async (menu, beside) => {
      await page("HIMAL", menu);
      expect(Boolean(cartColumn())).toBe(beside);
    },
  );

  it.each(menus)("%s lists every dish with a way to add it", async (menu) => {
    await page("HIMAL", menu);
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(4);
    expect(
      screen.getByRole("link", { name: "Add Vegetable curry" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Choose options for Chicken momo" }),
    ).toBeVisible();
    expect(screen.getByText("Sold out")).toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toBeInTheDocument();
  });

  it("the printed menu shows no photos", async () => {
    const { container } = await page("HIMAL", "PRINTED_MENU");
    expect(container.querySelector("[data-category] img")).toBeNull();
  });

  it("the photo grid names a dish that has no photo on its tile", async () => {
    const { container } = await page("HIMAL", "PHOTO_GRID");
    expect(container.querySelectorAll("[data-category] img")).toHaveLength(1);
  });

  it("the side layout counts the dishes in each category", async () => {
    await page("HIMAL", "SIDE_CATEGORIES");
    const nav = screen.getByRole("navigation", { name: /categor/i });
    expect(
      within(nav).getByRole("link", { name: /Starters/ }),
    ).toHaveTextContent("2");
  });
});
