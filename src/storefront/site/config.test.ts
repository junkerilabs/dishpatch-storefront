import { afterEach, describe, expect, it, vi } from "vitest";
import { SiteFooter } from "@/api/generated/model/siteFooter";
import { SiteHeader } from "@/api/generated/model/siteHeader";
import { SiteSectionType } from "@/api/generated/model/siteSectionType";
import { SiteTheme } from "@/api/generated/model/siteTheme";
import { SiteTop } from "@/api/generated/model/siteTop";
import { isThemeName } from "@/storefront/theme";
import type { ThemeInput } from "@/storefront/theme/schema";
import {
  contentSchema,
  defaultSiteConfig,
  lookSchema,
  readSiteDesign,
  siteConfigSchema,
} from "./config";
import { siteConfigFixture } from "./fixture";
import { footers, headers, knownThemes, sectionTypes, tops } from "./options";

const read = (raw: unknown) => {
  const problems: string[] = [];
  return { config: readSiteDesign(raw, (p) => problems.push(p)), problems };
};
const valid = () =>
  structuredClone(siteConfigFixture) as never as {
    look: Record<string, unknown>;
    content: {
      top: Record<string, unknown>;
      sections: Record<string, unknown>[];
    };
  };

describe("what the backend can return", () => {
  const missing = (theirs: Record<string, string>, ours: string[]) =>
    Object.values(theirs).filter((name) => !ours.includes(name));

  it("has no theme, header, top, footer or section the site does not know", () => {
    expect({
      themes: missing(SiteTheme, knownThemes),
      headers: missing(SiteHeader, headers),
      tops: missing(SiteTop, tops),
      footers: missing(SiteFooter, footers),
      sections: missing(SiteSectionType, sectionTypes),
    }).toEqual({
      themes: [],
      headers: [],
      tops: [],
      footers: [],
      sections: [],
    });
  });

  it("has a theme file for every theme name", () => {
    const files = import.meta.glob<Record<string, ThemeInput>>(
      "../theme/data/*.ts",
      { eager: true },
    );
    const onFile = Object.values(files).flatMap((file) =>
      Object.values(file).map((theme) => theme.id.toUpperCase()),
    );
    expect(knownThemes.filter((name) => !onFile.includes(name))).toEqual([]);
  });
});

describe("a valid design", () => {
  it("is read as it is, with nothing to report", () => {
    const { config, problems } = read(siteConfigFixture);
    expect(config).toEqual(siteConfigFixture);
    expect(problems).toEqual([]);
  });

  it("fits the checked shape", () => {
    expect(siteConfigSchema.safeParse(siteConfigFixture).success).toBe(true);
  });

  it("keeps the look apart from the content", () => {
    // The operator's part takes nothing but the four names.
    expect(
      lookSchema.safeParse({ ...siteConfigFixture.look, sections: [] }).success,
    ).toBe(false);
    // The owner's part cannot carry a theme.
    const content = contentSchema.parse({
      ...siteConfigFixture.content,
      theme: "TABLE",
    });
    expect(content).not.toHaveProperty("theme");
  });

  it("keeps the sections in the owner's order, switched off ones too", () => {
    const { config } = read(siteConfigFixture);
    expect(config.content.sections.map((s) => s.type)).toEqual(
      siteConfigFixture.content.sections.map((s) => s.type),
    );
    expect(
      config.content.sections.find((s) => s.type === "REWARDS")?.enabled,
    ).toBe(false);
  });

  it("reads the backend's empty design for a new restaurant", () => {
    const { config, problems } = read({
      look: {
        theme: "HIMAL",
        header: "CLASSIC",
        top: "STILL_PHOTO",
        footer: "SIMPLE",
      },
      content: { top: { imageUrls: [] }, sections: [] },
    });
    expect(config).toEqual(defaultSiteConfig);
    expect(problems).toEqual([]);
  });

  it("treats a null member as left out", () => {
    const design = valid();
    design.content.top.videoUrl = null;
    design.content.sections[0].text = null;
    expect(read(design).problems).toEqual([]);
  });
});

describe("a design this version does not fully know", () => {
  it.each([
    // Himal's own header, top and footer, as its board shows them.
    ["header", "A_HEADER_ADDED_LATER", "FLOATING"],
    ["top", "A_TOP_ADDED_LATER", "STILL_PHOTO"],
    ["footer", 7, "COLUMNS"],
  ])(
    "falls back to the theme's own for an unknown %s and names it",
    (part, value, fallback) => {
      const design = valid();
      design.look[part] = value;
      const { config, problems } = read(design);
      expect(config.look[part as "header"]).toBe(fallback);
      expect(problems).toEqual([
        `${part} ${JSON.stringify(value)}, using ${fallback}`,
      ]);
      // The rest of the design is untouched.
      expect(config.content).toEqual(siteConfigFixture.content);
    },
  );

  it("gives a design that names only a theme that theme's own header, top and footer", () => {
    const design = valid();
    design.look = { theme: "STACK" };
    const { config, problems } = read(design);
    expect(config.look).toEqual({
      theme: "STACK",
      header: "CLASSIC",
      top: "STILL_PHOTO",
      footer: "BIG_NAME",
    });
    // Leaving them out is no fault, so nothing is logged.
    expect(problems).toEqual([]);
  });

  it("keeps the operator's HTML blocks, and leaves out one it cannot read", () => {
    const design = valid() as ReturnType<typeof valid> & {
      htmlBlocks?: unknown[];
    };
    expect(read(design).config.htmlBlocks).toBeUndefined();
    const id = "0a8f1c1e-5d1b-4b7e-9a57-3f3d0e6f1a11";
    design.htmlBlocks = [
      { id, html: "<p>Hello</p>", width: "EDGE_TO_EDGE", frameSources: [] },
      { id, html: "<p>No width</p>", width: null },
      { id: "not-an-id", html: "<p>Lost</p>", width: "PAGE_COLUMN" },
      { id, html: "<p>Odd</p>", width: "A_WIDTH_ADDED_LATER" },
    ];
    const { config, problems } = read(design);
    expect(config.htmlBlocks).toEqual([
      { id, html: "<p>Hello</p>", width: "EDGE_TO_EDGE" },
      { id, html: "<p>No width</p>", width: "PAGE_COLUMN" },
    ]);
    expect(problems).toEqual([
      "an HTML block, left out",
      "an HTML block, left out",
    ]);
    // The rest of the design is untouched.
    expect(config.content).toEqual(siteConfigFixture.content);
  });

  it("keeps the menu layout a design names, and leaves it out otherwise", () => {
    const design = valid();
    design.look.menu = "PRINTED_MENU";
    expect(read(design).config.look.menu).toBe("PRINTED_MENU");
    delete design.look.menu;
    const unnamed = read(design);
    expect(unnamed.config.look.menu).toBeUndefined();
    expect(unnamed.problems).toEqual([]);
  });

  it("uses the theme's own menu layout for one it has never heard of", () => {
    const design = valid();
    design.look.menu = "A_MENU_ADDED_LATER";
    const { config, problems } = read(design);
    expect(config.look.menu).toBeUndefined();
    expect(problems.join()).toContain("menu");
    // The rest of the design is untouched.
    expect(config.content).toEqual(siteConfigFixture.content);
  });

  it("can draw every theme the backend names", () => {
    // None is waiting to be built, so no design falls back for its theme.
    expect(knownThemes.filter((name) => !isThemeName(name))).toEqual([]);
  });

  it("uses the default theme for a name it has never heard of", () => {
    const design = valid();
    design.look.theme = "constructor";
    const { config, problems } = read(design);
    expect(config.look.theme).toBe("HIMAL");
    expect(problems).toEqual(['theme "constructor", using HIMAL']);
  });

  it("leaves out an unknown section, names it, and keeps the others", () => {
    const design = valid();
    design.content.sections.splice(1, 0, {
      type: "A_SECTION_ADDED_LATER",
      enabled: true,
    });
    const { config, problems } = read(design);
    expect(config.content.sections).toEqual(siteConfigFixture.content.sections);
    expect(problems).toEqual(['section "A_SECTION_ADDED_LATER", left out']);
  });

  it.each([
    "http://images.example.test/a.jpg",
    "javascript:alert(1)",
    "//evil.example/a.jpg",
    "data:image/png;base64,AAAA",
  ])("leaves out a section whose picture is not HTTPS: %s", (imageUrl) => {
    const design = valid();
    design.content.sections = [{ type: "STORY", enabled: true, imageUrl }];
    const { config, problems } = read(design);
    expect(config.content.sections).toEqual([]);
    expect(problems).toEqual(['section "STORY", left out']);
  });

  it.each(["javascript:alert(1)", "//evil.example", "http://plain.example"])(
    "leaves out a section with an unsafe link: %s",
    (linkUrl) => {
      const design = valid();
      design.content.sections = [
        { type: "GALLERY", enabled: true, items: [{ linkUrl }] },
      ];
      expect(read(design).config.content.sections).toEqual([]);
    },
  );

  it("accepts a link to a page on this site, or an HTTPS address", () => {
    const design = valid();
    design.content.sections = [
      {
        type: "GALLERY",
        enabled: true,
        items: [{ linkUrl: "/menu" }, { linkUrl: "https://example.test/a" }],
      },
    ];
    expect(read(design).problems).toEqual([]);
  });

  it("drops a bad top picture but keeps the heading", () => {
    const design = valid();
    design.content.top.imageUrls = [
      "http://plain.example/a.jpg",
      "https://images.example.test/top.jpg",
    ];
    const { config } = read(design);
    expect(config.content.top).toEqual(siteConfigFixture.content.top);
  });
});

describe("a missing or broken design", () => {
  it.each([undefined, null])("is the default, and says so: %s", (raw) => {
    const { config, problems } = read(raw);
    expect(config).toEqual(defaultSiteConfig);
    expect(problems[0]).toBe("no design");
  });

  it.each(["<html>", 42, [], { look: "HIMAL", content: [] }])(
    "never throws, whatever arrives: %j",
    (raw) => {
      expect(read(raw).config).toEqual(defaultSiteConfig);
    },
  );
});

describe("the one function that loads the design", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  const load = async (
    backend: Partial<
      Record<"getSiteDesign" | "previewSiteDesign", () => Promise<unknown>>
    >,
  ) => {
    // There is no request in a unit test for Next.js to wait for.
    vi.doMock("next/server", () => ({ connection: async () => {} }));
    vi.doMock(
      "@/api/generated/endpoints/site-design-controller/site-design-controller",
      () => backend,
    );
    return import("./get-site-config");
  };
  // The class as the freshly loaded module sees it.
  const problem = async (status: number) => {
    const { ApiProblem } = await import("@/api/http");
    return new ApiProblem({}, new Response(null, { status }));
  };

  it("returns the published design", async () => {
    const { getSiteConfig } = await load({
      getSiteDesign: async () => ({ data: siteConfigFixture }),
    });
    expect(await getSiteConfig()).toEqual(siteConfigFixture);
  });

  it("opens the site on the default when the backend fails, and logs it", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getSiteConfig } = await load({
      getSiteDesign: async () => {
        throw await problem(500);
      },
    });
    expect(await getSiteConfig()).toEqual(defaultSiteConfig);
    expect(log.mock.calls[0][0]).toContain("could not be loaded");
  });

  it("logs each option it had to replace", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getSiteConfig } = await load({
      getSiteDesign: async () => ({
        data: {
          ...siteConfigFixture,
          look: { ...siteConfigFixture.look, footer: "A_FOOTER_ADDED_LATER" },
        },
      }),
    });
    expect((await getSiteConfig()).look.footer).toBe("COLUMNS");
    expect(log).toHaveBeenCalledWith(
      'Site design (published): footer "A_FOOTER_ADDED_LATER", using COLUMNS',
    );
  });

  it("says a preview has ended when the backend no longer knows the link", async () => {
    const { getSitePreview } = await load({
      previewSiteDesign: async () => {
        throw await problem(404);
      },
    });
    expect(await getSitePreview("a-token-that-ran-out-0001")).toBe("ended");
  });

  it.each([
    "",
    "short",
    "../../admin/site-design",
    "a b c d e f g h i j k l m n o p",
  ])("never sends the backend a token that is not one: %j", async (token) => {
    const previewSiteDesign = vi.fn();
    const { getSitePreview } = await load({ previewSiteDesign });
    expect(await getSitePreview(token)).toBe("ended");
    expect(previewSiteDesign).not.toHaveBeenCalled();
  });

  it("asks for a preview without any cache", async () => {
    const previewSiteDesign = vi.fn(async () => ({ data: siteConfigFixture }));
    const { getSitePreview } = await load({ previewSiteDesign });
    expect(await getSitePreview("a-token-that-still-works")).toEqual(
      siteConfigFixture,
    );
    expect(previewSiteDesign).toHaveBeenCalledWith("a-token-that-still-works", {
      cache: "no-store",
    });
  });

  it("does not hide a backend failure behind 'ended'", async () => {
    const { getSitePreview } = await load({
      previewSiteDesign: async () => {
        throw await problem(500);
      },
    });
    await expect(getSitePreview("a-token-that-still-works")).rejects.toThrow();
  });

  it("keeps an operator's HTML block with its id, so a save does not lose it", () => {
    const blockId = "00000000-0000-4000-8000-0000000000b1";
    const config = readSiteDesign(
      {
        look: { theme: "HIMAL" },
        content: {
          sections: [{ type: "HTML_BLOCK", enabled: true, blockId }],
        },
      },
      () => undefined,
    );
    expect(config.content.sections).toEqual([
      { type: "HTML_BLOCK", enabled: true, blockId, items: [] },
    ]);
  });
});
