import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { SiteSection } from "@/storefront/site/config";
import { siteConfigFixture } from "@/storefront/site/fixture";
import { themeSchema } from "@/storefront/theme/schema";
import { PlainFooter, PlainHeader, PlainTop } from "./plain";
import { registry as builtIn } from "./registry";
import { HomePage, renderSections, SiteShell } from "./render";
import type { Registry, SectionComponent, Site } from "./types";

const theme = themeSchema.parse((await import("../theme/data/himal")).himal);
const section = (
  type: SiteSection["type"],
  heading: string,
  enabled = true,
): SiteSection => ({ type, heading, enabled, items: [] });
const siteWith = (sections: SiteSection[]): Site => ({
  config: {
    ...siteConfigFixture,
    content: { top: { heading: "The top", imageUrls: [] }, sections },
  },
  theme,
  restaurant: { name: "Test Kitchen" },
  name: "Test Kitchen",
  locations: [],
  location: undefined,
  details: undefined,
  now: new Date("2026-12-23T18:00:00Z"),
});

const Heading: SectionComponent = ({ section }) => <h2>{section.heading}</h2>;
const FailsToLoad: SectionComponent = async () => {
  throw new Error("the reviews service is down");
};
const Broken = (): never => {
  throw new Error("cannot draw");
};
const FailsToDraw: SectionComponent = () => <Broken />;
const Empty: SectionComponent = () => null;
const plain = {
  CLASSIC: PlainHeader,
  STILL_PHOTO: PlainTop,
  SIMPLE: PlainFooter,
};
const registryWith = (sections: Registry["sections"]): Registry => ({
  sections,
  headers: Object.fromEntries(
    Object.keys(builtIn.headers).map((name) => [name, plain.CLASSIC]),
  ) as Registry["headers"],
  tops: Object.fromEntries(
    Object.keys(builtIn.tops).map((name) => [name, plain.STILL_PHOTO]),
  ) as Registry["tops"],
  footers: Object.fromEntries(
    Object.keys(builtIn.footers).map((name) => [name, plain.SIMPLE]),
  ) as Registry["footers"],
});
const draw = async (
  site: Site,
  sections: Registry["sections"],
  problems: string[] = [],
) => {
  const drawn = await renderSections(site, {
    registry: registryWith(sections),
    report: (problem) => problems.push(problem),
  });
  render(<div>{drawn}</div>);
  return screen.queryAllByRole("heading").map((h) => h.textContent);
};

describe("the home page's sections", () => {
  it("come in the owner's order", async () => {
    const site = siteWith([
      section("STORY", "Story"),
      section("FEATURED_DISHES", "Dishes"),
      section("QUESTIONS", "Questions"),
    ]);
    expect(
      await draw(site, {
        STORY: Heading,
        FEATURED_DISHES: Heading,
        QUESTIONS: Heading,
      }),
    ).toEqual(["Story", "Dishes", "Questions"]);
  });

  it("leave out one that is switched off", async () => {
    const site = siteWith([
      section("STORY", "Story"),
      section("REWARDS", "Rewards", false),
    ]);
    expect(await draw(site, { STORY: Heading, REWARDS: Heading })).toEqual([
      "Story",
    ]);
  });

  it("leave out a type with no component, and log its name", async () => {
    const problems: string[] = [];
    const site = siteWith([
      section("CATERING", "Catering"),
      section("STORY", "Story"),
    ]);
    expect(await draw(site, { STORY: Heading }, problems)).toEqual(["Story"]);
    expect(problems).toEqual(["no component for section CATERING, left out"]);
  });

  it("leave out one that fails while loading, and show the rest", async () => {
    const problems: string[] = [];
    const site = siteWith([
      section("STORY", "Story"),
      section("REVIEWS", "Reviews"),
      section("QUESTIONS", "Questions"),
    ]);
    expect(
      await draw(
        site,
        { STORY: Heading, REVIEWS: FailsToLoad, QUESTIONS: Heading },
        problems,
      ),
    ).toEqual(["Story", "Questions"]);
    expect(problems).toEqual([
      "section REVIEWS failed and was left out: Error: the reviews service is down",
    ]);
  });

  it("leave out one that fails while being drawn, and show the rest", async () => {
    const site = siteWith([
      section("GALLERY", "Gallery"),
      section("STORY", "Story"),
    ]);
    expect(await draw(site, { GALLERY: FailsToDraw, STORY: Heading })).toEqual([
      "Story",
    ]);
  });

  it("leave out one with nothing to show", async () => {
    const site = siteWith([
      section("REVIEWS", "No reviews yet"),
      section("STORY", "Story"),
    ]);
    expect(await draw(site, { REVIEWS: Empty, STORY: Heading })).toEqual([
      "Story",
    ]);
  });

  it("can hold the same type twice", async () => {
    const site = siteWith([section("STORY", "One"), section("STORY", "Two")]);
    expect(await draw(site, { STORY: Heading })).toEqual(["One", "Two"]);
  });

  it("give a section only its own content and the site", async () => {
    const given: unknown[] = [];
    const site = siteWith([section("STORY", "Story")]);
    await draw(site, {
      STORY: (props) => {
        given.push(props);
        return null;
      },
    });
    expect(given).toEqual([{ section: site.config.content.sections[0], site }]);
  });
});

describe("the registry", () => {
  it("has a component for every header, top and footer the config can name", () => {
    for (const part of ["headers", "tops", "footers"] as const)
      for (const [name, component] of Object.entries(builtIn[part]))
        expect(component, `${part} ${name}`).toBeTypeOf("function");
  });

  it("keeps Catering off the page until its screens are decided", () => {
    expect(builtIn.sections).not.toHaveProperty("CATERING");
  });
});

describe("the page frame", () => {
  it("puts the header, the page and the footer on every page", () => {
    const site = siteWith([]);
    render(
      <SiteShell site={site} registry={registryWith({})}>
        <h1>Any page</h1>
      </SiteShell>,
    );
    expect(screen.getByRole("banner")).toHaveTextContent("Test Kitchen");
    expect(screen.getByRole("main")).toHaveTextContent("Any page");
    expect(screen.getByRole("contentinfo")).toHaveTextContent(
      "Powered by Dishpatch",
    );
    expect(
      screen.getByRole("link", { name: "Skip to the page" }),
    ).toHaveAttribute("href", "#main");
  });

  it("builds the home page from the config: top first, then the sections", async () => {
    const site = siteWith([section("STORY", "Story")]);
    render(
      await HomePage({ site, registry: registryWith({ STORY: Heading }) }),
    );
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual([
      "The top",
      "Story",
    ]);
    // One header, inside the top.
    expect(screen.getAllByRole("banner")).toHaveLength(1);
  });
});

describe("the lint rule for sections", () => {
  // Biome judges a file by where it is, so the test puts one there.
  const lint = (folder: string, source: string) => {
    const dir = `src/storefront/${folder}/lint-test`;
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/sample.ts`, source);
    try {
      execFileSync("npx", ["biome", "lint", `${dir}/sample.ts`], {
        stdio: "pipe",
      });
      return "";
    } catch (error) {
      const { stdout, stderr } = error as { stdout: Buffer; stderr: Buffer };
      return `${stdout}${stderr}`;
    } finally {
      rmSync(dir, { recursive: true });
    }
  };

  it.each([
    'import { cart } from "@/storefront/ordering/cart";\n\nexport const a = cart;\n',
    'import { loadStripe } from "@stripe/stripe-js";\n\nexport const a = loadStripe;\n',
    'import { CheckoutForm } from "@/storefront/checkout-form";\n\nexport const a = CheckoutForm;\n',
  ])(
    "refuses ordering, cart and payment code in a section",
    (source) => {
      expect(lint("sections", source)).toContain("A section only shows");
    },
    20_000,
  );

  it("allows the same import elsewhere in the storefront", () => {
    expect(
      lint(
        "site",
        'import { loadStripe } from "@stripe/stripe-js";\n\nexport const a = loadStripe;\n',
      ),
    ).toBe("");
  }, 20_000);
});
