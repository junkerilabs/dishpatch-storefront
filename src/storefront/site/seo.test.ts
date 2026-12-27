import { describe, expect, it } from "vitest";
import type { Site } from "@/storefront/sections/types";
import { originOf } from "./main-address";
import {
  jsonLdText,
  menuJsonLd,
  privatePaths,
  restaurantJsonLd,
  siteMetadata,
  siteRobots,
  siteSitemap,
} from "./seo";
import { siteFixture } from "./site-fixture";

/** Two restaurants on one deploy, as different as two sites are. */
async function momo(): Promise<Site> {
  const site = await siteFixture("HIMAL", {
    content: {
      top: {
        heading: "Folded by hand",
        text: "Momo steamed to order,   and thukpa for cold days.",
        imageUrls: ["https://img.momo.test/top.jpg"],
      },
      sections: [],
    },
    restaurant: {
      name: "Namche Kitchen",
      branding: { logoUrl: "https://img.momo.test/logo.png" },
    },
  });
  return { ...site, name: "Namche Kitchen", reservations: true };
}
async function pasta(): Promise<Site> {
  const site = await siteFixture("TABLE", {
    content: { top: { imageUrls: [] }, sections: [] },
    restaurant: { name: "Pasta House" },
    locations: [
      {
        id: "old-town",
        name: "Old Town",
        phone: "+12175550199",
        acceptsPickup: true,
        acceptsDelivery: true,
        address: { line1: "9 Mill Lane", city: "Decatur", countryCode: "US" },
      },
    ],
    details: undefined,
  });
  return { ...site, name: "Pasta House" };
}
const text = (value: unknown) => JSON.stringify(value);

describe("a restaurant's metadata", () => {
  it("is its own: name, words, picture, icon and address", async () => {
    const data = siteMetadata(await momo(), "https://namche.example");
    expect(data.metadataBase?.toString()).toBe("https://namche.example/");
    expect(data.title).toEqual({
      default: expect.stringMatching(/^Namche Kitchen.* · Order online$/),
      template: "%s · Namche Kitchen",
    });
    // The owner's own words, tidied.
    expect(data.description).toBe(
      "Momo steamed to order, and thukpa for cold days.",
    );
    expect(data.alternates).toEqual({ canonical: "./" });
    expect(data.openGraph).toMatchObject({
      siteName: "Namche Kitchen",
      url: "./",
      images: [{ url: "https://img.momo.test/top.jpg", alt: "Namche Kitchen" }],
    });
    expect(data.twitter).toMatchObject({ card: "summary_large_image" });
    expect(data.icons).toEqual({
      icon: "https://img.momo.test/logo.png",
      apple: "https://img.momo.test/logo.png",
    });
  });

  it("holds nothing of another restaurant, or of the platform", async () => {
    const [first, second] = [
      siteMetadata(await momo(), "https://namche.example"),
      siteMetadata(await pasta(), "https://pasta.example"),
    ];
    expect(text(second)).not.toMatch(/Namche|momo|namche\.example/i);
    expect(text(first)).not.toMatch(/Pasta|pasta\.example/i);
    for (const data of [first, second])
      expect(text(data)).not.toMatch(/dishpatch|coneeko/i);
    // No words or photo of its own yet: a plain sentence, and no picture.
    expect(second.description).toBe(
      "Order online from Pasta House in Decatur for pickup or delivery. See the menu, hours and how to find us.",
    );
    expect(second.openGraph).not.toHaveProperty("images");
    expect(second.twitter).toMatchObject({ card: "summary" });
    expect(second).not.toHaveProperty("icons");
  });
});

describe("the sitemap and robots file", () => {
  it("list the pages anyone can open, at the restaurant's main address", async () => {
    const entries = siteSitemap(await momo(), "https://namche.example");
    expect(entries.map((entry) => entry.url)).toEqual([
      "https://namche.example/",
      "https://namche.example/menu",
      "https://namche.example/locations",
      "https://namche.example/reserve",
      "https://namche.example/contact",
    ]);
    // One location, no bookings: no picker and no booking page.
    expect(
      siteSitemap(await pasta(), "https://pasta.example").map(
        (entry) => entry.url,
      ),
    ).toEqual([
      "https://pasta.example/",
      "https://pasta.example/menu",
      "https://pasta.example/contact",
    ]);
  });

  it("keep account, checkout, order and admin pages out of search", () => {
    const robots = siteRobots("https://namche.example", true);
    expect(robots.sitemap).toBe("https://namche.example/sitemap.xml");
    expect(robots.rules).toEqual([
      { userAgent: "*", allow: "/", disallow: privatePaths },
    ]);
    for (const path of ["/account", "/checkout", "/orders", "/admin", "/cart"])
      expect(privatePaths).toContain(path);
    for (const path of privatePaths)
      for (const open of ["/menu", "/contact", "/locations", "/reserve"])
        expect(open.startsWith(path)).toBe(false);
  });

  it("close the whole site anywhere but production", () => {
    expect(siteRobots("https://staging.example", false)).toEqual({
      rules: [{ userAgent: "*", disallow: "/" }],
    });
  });
});

describe("the data for search engines", () => {
  it("describes each location as a restaurant, with its hours and no ratings", async () => {
    const site = await momo();
    const data = restaurantJsonLd(site, "https://namche.example");
    const graph = data["@graph"] as Record<string, unknown>[];
    expect(graph).toHaveLength(site.locations.length);
    const first = graph[0];
    expect(first).toMatchObject({
      "@type": "Restaurant",
      url: "https://namche.example/",
      hasMenu: "https://namche.example/menu",
      acceptsReservations: "https://namche.example/reserve",
      address: { "@type": "PostalAddress" },
    });
    expect(String(first.name)).toContain("Namche Kitchen");
    const hours = first.openingHoursSpecification as Record<string, string>[];
    expect(hours.length).toBeGreaterThan(0);
    for (const window of hours) {
      expect(window.dayOfWeek).toMatch(/^https:\/\/schema\.org\/\w+day$/);
      expect(window.opens).toMatch(/^\d{2}:\d{2}$/);
      expect(window.closes).toMatch(/^\d{2}:\d{2}$/);
    }
    // The owner copies reviews in from other sites: they are not ours to rate with.
    expect(text(data)).not.toMatch(/rating|review/i);
  });

  it("gives a day open around the clock as 00:00 to 23:59, and leaves other hours alone", async () => {
    const site = await momo();
    const hours = (
      weeklyHours: NonNullable<typeof site.details>["weeklyHours"],
    ) =>
      (
        restaurantJsonLd(
          { ...site, details: { ...site.details, weeklyHours } },
          "https://namche.example",
        )["@graph"] as Record<string, unknown>[]
      )[0].openingHoursSpecification as Record<string, string>[];
    const of = (opensAt: string, closesAt: string) => {
      const [window] = hours([{ day: "MONDAY", opensAt, closesAt }]);
      return `${window.opens} to ${window.closes}`;
    };
    // Open all day: "00:00 to 00:00" would read as closed all day.
    expect(of("00:00:00", "00:00:00")).toBe("00:00 to 23:59");
    expect(of("00:00", "24:00")).toBe("00:00 to 23:59");
    // A normal day.
    expect(of("11:00:00", "21:30:00")).toBe("11:00 to 21:30");
    // A night that runs past midnight, and one that ends at it.
    expect(of("18:00:00", "02:00:00")).toBe("18:00 to 02:00");
    expect(of("17:00:00", "00:00:00")).toBe("17:00 to 00:00");
    // Every day of a week that never closes.
    const week = hours(
      ["MONDAY", "TUESDAY", "SUNDAY"].map((day) => ({
        day,
        opensAt: "00:00:00",
        closesAt: "00:00:00",
      })) as NonNullable<typeof site.details>["weeklyHours"],
    );
    expect(week.map((window) => window.closes)).toEqual([
      "23:59",
      "23:59",
      "23:59",
    ]);
  });

  it("leaves out what a restaurant has not filled in", async () => {
    const data = restaurantJsonLd(await pasta(), "https://pasta.example");
    const [only] = data["@graph"] as Record<string, unknown>[];
    expect(only).toEqual({
      "@type": "Restaurant",
      "@id": "https://pasta.example/#location-old-town",
      name: "Pasta House",
      url: "https://pasta.example/",
      telephone: "+12175550199",
      address: {
        "@type": "PostalAddress",
        streetAddress: "9 Mill Lane",
        addressLocality: "Decatur",
        addressCountry: "US",
      },
      hasMenu: "https://pasta.example/menu",
    });
  });

  it("lists the live menu with the server's prices", async () => {
    const site = await momo();
    const data = menuJsonLd(site, "https://namche.example", {
      categories: [
        {
          name: "Momo",
          items: [
            {
              name: "Chicken momo",
              description: "Eight, steamed.",
              price: "12.50",
              imageUrl: "https://img.momo.test/momo.jpg",
            },
            { name: "Thukpa", price: "14.00", available: false },
            { name: "Market fish" },
          ],
        },
        { name: "Empty", items: [] },
      ],
    });
    expect(data).toMatchObject({
      "@type": "Menu",
      url: "https://namche.example/menu",
      hasMenuSection: [
        {
          "@type": "MenuSection",
          name: "Momo",
          hasMenuItem: [
            {
              name: "Chicken momo",
              description: "Eight, steamed.",
              image: "https://img.momo.test/momo.jpg",
              offers: {
                price: "12.50",
                priceCurrency: site.details?.currency,
                availability: "https://schema.org/InStock",
              },
            },
            {
              name: "Thukpa",
              offers: { availability: "https://schema.org/OutOfStock" },
            },
            { "@type": "MenuItem", name: "Market fish" },
          ],
        },
      ],
    });
    expect(
      menuJsonLd(site, "https://namche.example", undefined),
    ).toBeUndefined();
  });

  it("cannot break out of its script tag", () => {
    expect(jsonLdText({ name: "</script><script>alert(1)" })).not.toContain(
      "<",
    );
  });
});

describe("the address pages are found at", () => {
  it("is HTTPS on a restaurant's domain, whatever the caller claims", () => {
    expect(originOf("namche.example", "https")).toBe("https://namche.example");
    expect(originOf("namche.example", null)).toBe("https://namche.example");
    expect(originOf("namche.example", "http, https")).toBe(
      "https://namche.example",
    );
  });
  it("is as the request came on a developer's machine", () => {
    expect(originOf("demo.localhost:3000", null)).toBe(
      "http://demo.localhost:3000",
    );
    expect(originOf(null, "https")).toBeUndefined();
  });
});
