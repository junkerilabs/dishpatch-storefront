import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/api/session";
import { navLinks, pages } from "@/storefront/site/pages";
import { locationsFixture, siteFixture } from "@/storefront/site/site-fixture";
import { registry } from "../registry";
import { HeaderActions } from "./header-actions";
import { InfoStripHeader } from "./index";

let session: Session = { status: "signedOut", ended: false };
vi.mock("@/api/session", () => ({ useSession: () => session }));
let cartCount = 0;
vi.mock("@/storefront/site/use-cart-count", () => ({
  useCartCount: () => cartCount,
}));

afterEach(() => {
  session = { status: "signedOut", ended: false };
  cartCount = 0;
});

const links = [
  { label: "Menu", href: "/menu" },
  { label: "Our story", href: "/#story" },
];
const actions = (extra = {}) =>
  render(
    <HeaderActions
      links={links}
      name="Sample Kitchen"
      menuHref="/menu"
      cartHref="/cart"
      signInHref="/sign-in"
      accountHref="/account"
      {...extra}
    />,
  );

describe("the signed-in state", () => {
  it("offers Sign in to a guest", () => {
    actions();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/sign-in",
    );
    expect(screen.queryByRole("link", { name: /Your account/ })).toBeNull();
  });

  it("shows a signed-in guest their first name and initials", () => {
    session = {
      status: "signedIn",
      profile: { name: "Asha Rai", email: "asha@example.test" },
    };
    actions();
    const account = screen.getByRole("link", {
      name: /^Your account:\s*Asha$/,
    });
    expect(account).toHaveAttribute("href", "/account");
    expect(account).toHaveTextContent("Your account: ARAsha");
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });

  it("shows neither while the pages for them do not exist", () => {
    actions({ signInHref: undefined, accountHref: undefined });
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Your account/ })).toBeNull();
  });
});

describe("the cart", () => {
  it("says how many items it holds, in words a screen reader gets", () => {
    cartCount = 3;
    actions();
    const cart = screen.getByRole("link", { name: "Cart, 3 items" });
    expect(cart).toHaveAttribute("href", "/cart");
    expect(cart).toHaveTextContent("3");
  });

  it("has no badge when it is empty, and counts one item as one", () => {
    const { unmount } = actions();
    expect(
      screen.getByRole("link", { name: "Cart, 0 items" }),
    ).not.toHaveTextContent(/\d/);
    unmount();
    cartCount = 1;
    actions();
    expect(screen.getByRole("link", { name: "Cart, 1 item" })).toBeVisible();
  });

  it("is left out until there is a cart page", () => {
    actions({ cartHref: undefined });
    expect(screen.queryByRole("link", { name: /^Cart/ })).toBeNull();
  });
});

describe("the phone menu", () => {
  it("opens from its button, lists the links and the Order button", async () => {
    actions({ openText: "Open now · until 10 pm" });
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Open navigation" }),
    );
    const menu = screen.getByRole("dialog", { name: "Sample Kitchen" });
    expect(
      within(menu)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Menu", "Our story", "Sign in", "Order online"]);
    expect(menu).toHaveTextContent("Open now · until 10 pm");
  });

  it("works from the keyboard and gives focus back when closed", async () => {
    actions();
    const button = screen.getByRole("button", { name: "Open navigation" });
    button.focus();
    await userEvent.keyboard("{Enter}");
    const menu = await screen.findByRole("dialog");
    // The dialog moves focus into itself a moment after it opens.
    await waitFor(() =>
      expect(menu.contains(document.activeElement)).toBe(true),
    );
    // Tab stays inside the menu.
    for (let press = 0; press < 8; press++) {
      await userEvent.tab();
      expect(menu.contains(document.activeElement)).toBe(true);
    }
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button).toHaveFocus();
  });

  it("closes when a link is chosen", async () => {
    actions();
    await userEvent.click(
      screen.getByRole("button", { name: "Open navigation" }),
    );
    const story = within(screen.getByRole("dialog")).getByRole("link", {
      name: "Our story",
    });
    story.addEventListener("click", (event) => event.preventDefault());
    await userEvent.click(story);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers the account, not Sign in, to a signed-in guest", async () => {
    session = { status: "signedIn", profile: { name: "Asha Rai" } };
    actions();
    await userEvent.click(
      screen.getByRole("button", { name: "Open navigation" }),
    );
    const menu = within(screen.getByRole("dialog"));
    expect(menu.getByRole("link", { name: "Your account" })).toBeVisible();
    expect(menu.queryByRole("link", { name: "Sign in" })).toBeNull();
  });
});

describe("the links", () => {
  it("lead only to pages and sections that exist", async () => {
    const site = await siteFixture();
    // The fixture has Story and Locations on, Rewards off, Catering on.
    expect(navLinks(site)).toEqual([
      { label: "Menu", href: pages.menu },
      { label: "Our story", href: "/#story" },
      { label: "Locations", href: "/#locations" },
      { label: "Contact", href: "/contact" },
    ]);
  });

  it("never offer catering, gift cards, careers or press", async () => {
    const site = await siteFixture();
    for (const [name, Header] of Object.entries(registry.headers)) {
      const { unmount } = render(<Header site={site} inner />);
      expect(
        screen.queryByText(/catering|gift card|careers|press/i),
        name,
      ).toBeNull();
      unmount();
    }
  });
});

describe("the info strip", () => {
  it("names the location only when there is more than one", async () => {
    const many = await siteFixture();
    const { unmount } = render(<InfoStripHeader site={many} />);
    expect(
      screen.getByRole("link", {
        name: "Riverside · 12 Sample Street, Springfield",
      }),
    ).toHaveAttribute("href", expect.stringContaining("google.com/maps"));
    unmount();

    const one = await siteFixture("HIMAL", {
      locations: [locationsFixture[0]],
    });
    render(<InfoStripHeader site={one} />);
    expect(
      screen.getByRole("link", { name: "12 Sample Street, Springfield" }),
    ).toBeVisible();
    expect(screen.queryByText(/Riverside/)).toBeNull();
  });

  it("makes the phone number a link that dials", async () => {
    render(<InfoStripHeader site={await siteFixture()} />);
    expect(
      screen.getByRole("link", { name: "(217) 555-0100" }),
    ).toHaveAttribute("href", "tel:+12175550100");
  });
});

describe("the header over the photo", () => {
  it("is the classic header on every page but the home page's photo", async () => {
    const Header = registry.headers.OVER_PHOTO;
    const { container } = render(<Header site={await siteFixture()} inner />);
    expect(container.querySelector("[data-header]")).toHaveAttribute(
      "data-header",
      "classic",
    );
  });

  it("is see-through with white text on the home page's photo", async () => {
    const Header = registry.headers.OVER_PHOTO;
    const { container } = render(
      <Header site={await siteFixture()} overPhoto />,
    );
    expect(container.querySelector("[data-header]")).toHaveAttribute(
      "data-header",
      "over-photo",
    );
    expect(container.querySelector("header")?.className).toContain(
      "text-white",
    );
  });
});

describe("the pill some themes put on the photo", () => {
  it("is Smoke's and Marquee's header on the home page's photo", async () => {
    const Header = registry.headers.OVER_PHOTO;
    for (const theme of ["SMOKE", "MARQUEE"] as const) {
      const { container, unmount } = render(
        <Header site={await siteFixture(theme)} overPhoto />,
      );
      const header = container.querySelector("header");
      expect(header, theme).toHaveAttribute("data-header", "over-photo");
      // The logo is on the photo, in white; the links are on the card.
      expect(header?.querySelector(".sf-logo")?.className).toContain(
        "text-white",
      );
      expect(header?.querySelector("nav")?.parentElement?.className).toContain(
        "bg-card",
      );
      unmount();
    }
  });

  it("is the classic header on their other pages", async () => {
    const Header = registry.headers.OVER_PHOTO;
    const { container } = render(
      <Header site={await siteFixture("SMOKE")} inner />,
    );
    expect(container.querySelector("[data-header]")).toHaveAttribute(
      "data-header",
      "classic",
    );
  });
});

describe("the Order button", () => {
  it("is on the home page's header and on no other page's", async () => {
    const site = await siteFixture();
    for (const [name, Header] of Object.entries(registry.headers)) {
      const home = render(<Header site={site} />);
      expect(
        screen.getByRole("link", { name: "Order online" }),
        name,
      ).toHaveAttribute("href", pages.menu);
      home.unmount();
      const inner = render(<Header site={site} inner />);
      expect(
        screen.queryByRole("link", { name: "Order online" }),
        name,
      ).toBeNull();
      inner.unmount();
    }
  });

  it("names the menu where nobody can order, in the phone's menu too", async () => {
    const site = { ...(await siteFixture()), ordersOff: true };
    const Header = registry.headers.CLASSIC;
    render(<Header site={site} />);
    expect(screen.queryByRole("link", { name: "Order online" })).toBeNull();
    expect(screen.getByRole("link", { name: "View the menu" })).toHaveAttribute(
      "href",
      pages.menu,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Open navigation" }),
    );
    const menu = within(screen.getByRole("dialog"));
    expect(menu.queryByRole("link", { name: "Order online" })).toBeNull();
    expect(menu.getByRole("link", { name: "View the menu" })).toBeVisible();
  });
});
