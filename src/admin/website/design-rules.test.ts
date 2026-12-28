import { describe, expect, it } from "vitest";
import { z } from "zod";
import { sectionTypes } from "@/storefront/site/options";
import {
  addableSections,
  checkDraft,
  contentOf,
  draftOf,
  fieldsOf,
  isOperatorBlock,
  itemFields,
  lastChangeWords,
  moved,
  newItem,
  newSection,
  notDrawnYet,
  sameDraft,
  sectionFields,
  sectionName,
  topFields,
} from "./design-rules";

describe("the form read from the site config's schema", () => {
  it("asks for every field of a section that says how to ask for it", () => {
    expect(
      sectionFields.map(({ name, control, max }) => [name, control, max]),
    ).toEqual([
      ["heading", "line", 120],
      ["text", "lines", 4000],
      ["imageUrl", "picture", 2048],
      ["couponCode", "line", 50],
      ["items", "items", 30],
    ]);
    expect(itemFields.map(({ name, control }) => [name, control])).toEqual([
      ["title", "line"],
      ["text", "lines"],
      ["imageUrl", "picture"],
      ["linkUrl", "link"],
      ["menuItemId", "dish"],
    ]);
    expect(
      topFields.map(({ name, control, max }) => [name, control, max]),
    ).toEqual([
      ["heading", "line", 120],
      ["text", "lines", 500],
      ["imageUrls", "pictures", 10],
      ["videoUrl", "video", 2048],
    ]);
  });

  it("takes a field added to a schema with no new form", () => {
    const fields = fieldsOf(
      z.object({
        type: z.string(),
        byline: z.string().max(80).optional().meta({
          title: "Byline",
          control: "line",
          description: "Who wrote it.",
        }),
      }).shape,
    );
    expect(fields).toEqual([
      {
        name: "byline",
        label: "Byline",
        hint: "Who wrote it.",
        control: "line",
        max: 80,
      },
    ]);
  });

  it("names every section the backend knows, and one it adds later", () => {
    for (const type of sectionTypes) expect(sectionName(type)).not.toMatch(/_/);
    expect(sectionName("STORY")).toBe("Our story");
    expect(sectionName("CHEFS_TABLE")).toBe("Chefs table");
  });
});

const content = {
  top: {
    heading: "Folded by hand",
    imageUrls: ["https://photos.example/a.jpg"],
  },
  sections: [
    { type: "STORY" as const, enabled: true, heading: "How it started" },
    {
      type: "QUESTIONS" as const,
      enabled: false,
      items: [{ title: "Do you deliver?", text: "Pickup only." }],
    },
  ],
};

describe("the draft", () => {
  it("keeps an operator's HTML block as it came, and never offers one to add", () => {
    const content = {
      top: { imageUrls: [] },
      sections: [
        {
          type: "HTML_BLOCK" as const,
          enabled: false,
          blockId: "00000000-0000-4000-8000-0000000000b1",
          items: [],
        },
      ],
    };
    expect(contentOf(draftOf(content))).toEqual(content);
    expect(checkDraft(draftOf(content))).toEqual({});
    expect(isOperatorBlock("HTML_BLOCK")).toBe(true);
    expect(isOperatorBlock("STORY")).toBe(false);
    expect(notDrawnYet("HTML_BLOCK")).toBe(false);
    expect(addableSections.map((one) => one.value)).not.toContain("HTML_BLOCK");
    expect(sectionName("HTML_BLOCK")).toBe("HTML block");
  });

  it("goes into the form and comes back as it was", () => {
    const draft = draftOf(content);
    expect(draft.sections.map((one) => [one.type, one.enabled])).toEqual([
      ["STORY", true],
      ["QUESTIONS", false],
    ]);
    expect(draft.sections[0].values.heading).toBe("How it started");
    expect(contentOf(draft)).toEqual({
      top: content.top,
      sections: [{ ...content.sections[0], items: [] }, content.sections[1]],
    });
  });

  it("leaves out empty fields and empty items, and trims the rest", () => {
    const draft = draftOf(content);
    draft.sections[0].values.heading = "  Thirty years  ";
    draft.sections[0].values.text = "   ";
    draft.sections[0].items = [newItem(), { ...newItem(), title: "A photo" }];
    expect(contentOf(draft).sections?.[0]).toEqual({
      type: "STORY",
      enabled: true,
      heading: "Thirty years",
      items: [{ title: "A photo" }],
    });
  });

  it("knows when something was changed", () => {
    const draft = draftOf(content);
    expect(sameDraft(draft, draftOf(content))).toBe(true);
    const off = {
      ...draft,
      sections: draft.sections.map((one, at) =>
        at === 0 ? { ...one, enabled: false } : one,
      ),
    };
    expect(sameDraft(off, draft)).toBe(false);
    expect(
      sameDraft({ ...draft, sections: moved(draft.sections, 0, 1) }, draft),
    ).toBe(false);
    // Typing spaces changes nothing.
    draft.sections[0].values.text = "  ";
    expect(sameDraft(draft, draftOf(content))).toBe(true);
  });

  it("moves an entry and leaves the list alone when it cannot", () => {
    expect(moved(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moved(["a", "b", "c"], 0, 5)).toEqual(["a", "b", "c"]);
  });

  it("says what the site could not take, and where", () => {
    const draft = draftOf(content);
    draft.top.values.videoUrl = "http://videos.example/a.mp4";
    draft.sections[0].values.heading = "x".repeat(121);
    draft.sections[1].items[0].linkUrl = "//evil.example";
    draft.sections[1].items[0].menuItemId = "not-an-id";
    expect(checkDraft(draft)).toEqual({
      "top.videoUrl": "Use a full address that starts with https://",
      "sections.0.heading": "Keep it to 120 characters.",
      "sections.1.items.0.linkUrl":
        "Use a page of your site, such as /menu, or a full https:// address.",
      "sections.1.items.0.menuItemId": "Choose a dish from the menu.",
    });
    expect(checkDraft(draftOf(content))).toEqual({});
  });

  it("holds at most 20 sections", () => {
    const draft = draftOf(content);
    draft.sections = Array.from({ length: 21 }, () => newSection("GALLERY"));
    expect(checkDraft(draft).sections).toBe(
      "A home page holds at most 20 sections.",
    );
  });

  it("says who changed the design last", () => {
    const day = () => "December 2, 2026";
    expect(
      lastChangeWords(
        { lastChange: { at: "2026-12-02T15:00:00Z", byOperator: true } },
        day,
      ),
    ).toMatch(/^Last changed by \w+ on December 2, 2026$/);
    expect(
      lastChangeWords(
        {
          lastChange: {
            at: "2026-12-02T15:00:00Z",
            byOperator: false,
            name: "Pemba",
          },
        },
        day,
      ),
    ).toBe("Last changed by Pemba on December 2, 2026");
    expect(lastChangeWords({}, day)).toBeUndefined();
  });
});
