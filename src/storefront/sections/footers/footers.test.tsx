import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { footers } from "@/storefront/site/options";
import {
  detailsFixture,
  locationsFixture,
  siteFixture,
} from "@/storefront/site/site-fixture";
import { registry } from "../registry";
import type { Site } from "../types";
import { LegalFooter, PhoneOrderBar } from "./index";

const show = (option: (typeof footers)[number], site: Site) => {
  const Footer = registry.footers[option];
  return render(<Footer site={site} />);
};
const hrefs = () =>
  screen.getAllByRole("link").map((link) => link.getAttribute("href"));

describe.each(footers)("the %s footer", (option) => {
  it("is the page's footer, with the legal line", async () => {
    show(option, await siteFixture("HIMAL"));
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent("© Sample Kitchen");
    expect(footer).toHaveTextContent("Powered by Heyord");
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute(
      "href",
      "https://example.test/privacy",
    );
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute(
      "href",
      "https://example.test/terms",
    );
  });

  it("opens the map from the address and the phone from the number", async () => {
    const site = await siteFixture("HIMAL");
    show(option, site);
    const location = locationsFixture[0];
    const address = screen.getByRole("link", {
      name: new RegExp(location.address?.line1 ?? "no address"),
    });
    expect(address.getAttribute("href")).toMatch(/^https:\/\/.*maps/);
    expect(
      hrefs().filter((href) => href === `tel:${location.phone}`),
    ).toHaveLength(1);
  });

  it("links to the restaurant's social pages", async () => {
    show(option, await siteFixture("HIMAL"));
    const instagram = screen.getByRole("link", { name: "Instagram" });
    expect(instagram).toHaveAttribute(
      "href",
      detailsFixture.socialLinks?.instagram,
    );
    expect(instagram).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.queryByRole("link", { name: "X" })).toBeNull();
  });

  it("says where to get the restaurant's own app, once it has one", async () => {
    const site = await siteFixture("HIMAL");
    const { unmount } = show(option, site);
    expect(screen.getByRole("contentinfo")).not.toHaveTextContent("Get the");
    unmount();
    show(option, {
      ...site,
      restaurant: {
        ...site.restaurant,
        features: { customerApp: true },
        app: { appStoreUrl: "https://apps.apple.com/app/id1" },
      },
    });
    expect(screen.getByRole("link", { name: "App Store" })).toHaveAttribute(
      "href",
      "https://apps.apple.com/app/id1",
    );
    expect(screen.queryByRole("link", { name: "Google Play" })).toBeNull();
  });

  it("shows only what the restaurant has", async () => {
    const site = await siteFixture("HIMAL", {
      locations: [{ id: locationsFixture[0].id, name: "Downtown" }],
      details: undefined,
      restaurant: { name: "Sample Kitchen" },
    });
    show(option, site);
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent("© Sample Kitchen · Powered by Heyord");
    for (const name of ["Privacy", "Terms", "Instagram", "Facebook"])
      expect(screen.queryByRole("link", { name })).toBeNull();
    expect(screen.queryByText("Hours")).toBeNull();
    expect(screen.queryByText("Visit")).toBeNull();
    // Every link left goes to a page this site has.
    for (const href of hrefs()) expect(href).toMatch(/^\/(menu|contact|#|$)/);
  });

  it("never links to a terms page that is not HTTPS", async () => {
    const site = await siteFixture("HIMAL", {
      restaurant: {
        name: "Sample Kitchen",
        legal: {
          termsUrl: "javascript:alert(1)",
          privacyUrl: "http://example.test/privacy",
        },
      },
    });
    show(option, site);
    expect(screen.queryByRole("link", { name: "Terms" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Privacy" })).toBeNull();
  });
});

describe("hours", () => {
  it.each(["COLUMNS", "BIG_NAME", "ORDER_BUTTON"] as const)(
    "are in the %s footer, with closed days",
    async (option) => {
      show(option, await siteFixture("HIMAL"));
      const hours = screen.getByText("Hours").parentElement as HTMLElement;
      expect(within(hours).getByText("Monday")).toBeInTheDocument();
      expect(within(hours).getByText("Closed")).toBeInTheDocument();
      expect(
        within(hours).getByText("Tuesday to Thursday"),
      ).toBeInTheDocument();
      expect(within(hours).getAllByText("11 am – 11:30 pm")).toHaveLength(1);
    },
  );
});

describe("the footer with an order button", () => {
  it("offers pickup and delivery where the location takes them", async () => {
    show("ORDER_BUTTON", await siteFixture("HIMAL"));
    expect(screen.getByRole("link", { name: "Order pickup" })).toHaveAttribute(
      "href",
      "/menu?order=pickup",
    );
    expect(screen.getByText(/about 15 minutes/)).toBeInTheDocument();
  });

  it("offers the menu where the location takes neither", async () => {
    const site = await siteFixture("HIMAL", {
      locations: [
        {
          ...locationsFixture[0],
          acceptsPickup: false,
          acceptsDelivery: false,
        },
      ],
    });
    show("ORDER_BUTTON", site);
    expect(screen.queryByRole("link", { name: /^Order/ })).toBeNull();
    expect(screen.getByRole("link", { name: "View the menu" })).toHaveAttribute(
      "href",
      "/menu",
    );
    expect(screen.queryByText(/minutes/)).toBeNull();
  });
});

describe("where nobody can order", () => {
  it("the footer with an order button offers the menu, and promises no time", async () => {
    show("ORDER_BUTTON", { ...(await siteFixture("HIMAL")), ordersOff: true });
    expect(screen.queryByRole("link", { name: /^Order/ })).toBeNull();
    expect(screen.getByRole("link", { name: "View the menu" })).toHaveAttribute(
      "href",
      "/menu",
    );
    expect(screen.queryByText(/minutes/)).toBeNull();
  });

  it("the phone's bar leads to the menu, and starts no order", async () => {
    render(
      <PhoneOrderBar site={{ ...(await siteFixture()), ordersOff: true }} />,
    );
    const link = screen.getByRole("link");
    expect(link).toHaveTextContent(/^View the menu$/);
    expect(link).toHaveAttribute("href", "/menu");
    expect(screen.getByRole("navigation", { name: "The menu" })).toBeVisible();
  });
});

describe("the Simple footer, centred", () => {
  it("is how Table, Kaito and Olea draw it, with the same links", async () => {
    for (const theme of ["TABLE", "KAITO", "OLEA"] as const) {
      const site = await siteFixture(theme);
      const { unmount } = show("SIMPLE", site);
      const footer = screen.getByRole("contentinfo");
      expect(footer.className, theme).toContain("text-center");
      expect(
        within(screen.getByRole("navigation", { name: "Footer" }))
          .getAllByRole("link")
          .map((link) => link.getAttribute("href")),
      ).toContain("/menu");
      expect(footer).toHaveTextContent("© Sample Kitchen");
      unmount();
    }
  });

  it("is not how the other themes draw it", async () => {
    show("SIMPLE", await siteFixture("SAIGON"));
    expect(screen.getByRole("contentinfo").className).not.toContain(
      "text-center",
    );
  });
});

describe("the footer of a page about one order", () => {
  it("is the legal line alone", async () => {
    render(<LegalFooter site={await siteFixture()} />);
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent("© Sample Kitchen");
    expect(within(footer).queryByRole("navigation")).toBeNull();
    expect(hrefs()).toEqual([
      "https://example.test/privacy",
      "https://example.test/terms",
    ]);
  });
});

describe("the phone's Start order bar", () => {
  it("leads to the menu, and says how long pickup takes", async () => {
    render(<PhoneOrderBar site={await siteFixture()} />);
    const link = screen.getByRole("link", { name: /Start order/ });
    expect(link).toHaveAttribute("href", "/menu");
    expect(link).toHaveTextContent(
      `Pickup · ${detailsFixture.preparationMinutes} min`,
    );
  });

  it("promises no time the location has not given", async () => {
    render(
      <PhoneOrderBar
        site={await siteFixture("HIMAL", { details: undefined })}
      />,
    );
    expect(screen.getByRole("link", { name: "Start order" })).toBeVisible();
  });
});
