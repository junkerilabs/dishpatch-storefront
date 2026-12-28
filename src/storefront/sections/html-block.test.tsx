import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import type { SiteConfig, SiteSection } from "@/storefront/site/config";
import { siteConfigFixture } from "@/storefront/site/fixture";
import { themeSchema } from "@/storefront/theme/schema";
import { registry } from "./registry";
import { renderSections } from "./render";
import type { Site } from "./types";

const theme = themeSchema.parse((await import("../theme/data/himal")).himal);
const blockId = "0a8f1c1e-5d1b-4b7e-9a57-3f3d0e6f1a11";
const block = (enabled = true, id = blockId): SiteSection => ({
  type: "HTML_BLOCK",
  enabled,
  blockId: id,
  items: [],
});
const siteWith = (
  sections: SiteSection[],
  htmlBlocks: SiteConfig["htmlBlocks"],
): Site => ({
  config: {
    ...siteConfigFixture,
    content: { top: { imageUrls: [] }, sections },
    htmlBlocks,
  },
  theme,
  restaurant: { name: "Test Kitchen" },
  name: "Test Kitchen",
  locations: [],
  location: undefined,
  details: undefined,
  now: new Date("2026-12-23T18:00:00Z"),
});
const draw = async (site: Site) => {
  const problems: string[] = [];
  const view = render(
    <div>
      {
        await renderSections(site, {
          registry,
          report: (p) => problems.push(p),
        })
      }
    </div>,
  );
  return { ...view, problems };
};
const html =
  '<h2>Join our list</h2><p>News, <a href="https://example.test">once a month</a>.</p>';

it("draws an operator's block as a section, in the page's column", async () => {
  const { container, problems } = await draw(
    siteWith([block()], [{ id: blockId, html, width: "PAGE_COLUMN" }]),
  );
  expect(
    screen.getByRole("heading", { level: 2, name: "Join our list" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "once a month" })).toHaveAttribute(
    "href",
    "https://example.test",
  );
  expect(container.querySelector("[data-html-block]")).toHaveAttribute(
    "data-html-block",
    "PAGE_COLUMN",
  );
  expect(container.querySelector(".sf-html")).toHaveClass("sf-wrap");
  expect(problems).toEqual([]);
});

it("draws an edge to edge block without the page's side padding", async () => {
  const { container } = await draw(
    siteWith([block()], [{ id: blockId, html, width: "EDGE_TO_EDGE" }]),
  );
  expect(container.querySelector(".sf-html")).not.toHaveClass("sf-wrap");
});

it("leaves a hidden block off the page", async () => {
  const { container } = await draw(
    siteWith([block(false)], [{ id: blockId, html, width: "PAGE_COLUMN" }]),
  );
  expect(container.firstElementChild).toBeEmptyDOMElement();
});

it.each([
  ["the design holds no blocks", undefined],
  [
    "the design holds another block",
    [
      {
        id: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
        html,
        width: "PAGE_COLUMN" as const,
      },
    ],
  ],
  [
    "the block is empty",
    [{ id: blockId, html: "  ", width: "PAGE_COLUMN" as const }],
  ],
])("draws nothing when %s", async (_, htmlBlocks) => {
  const { container } = await draw(siteWith([block()], htmlBlocks));
  expect(container.firstElementChild).toBeEmptyDOMElement();
});
