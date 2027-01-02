import { describe, expect, it } from "vitest";
import { ApiProblem } from "@/api/http";
import {
  active,
  archived,
  inPart,
  matches,
  menuProblem,
  move,
  reach,
  typedPrice,
  versionTag,
} from "./menu-rules";

const problem = (status: number, code: string) =>
  new ApiProblem({ code, title: code }, new Response(null, { status }));

describe("moving a row", () => {
  it("puts one entry somewhere else and keeps the rest in order", () => {
    expect(move(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(move(["a", "b", "c", "d"], 3, 0)).toEqual(["d", "a", "b", "c"]);
  });
  it("leaves the list alone for a row that is not there", () => {
    expect(move(["a", "b"], 5, 0)).toEqual(["a", "b"]);
  });
});

describe("what the screen says", () => {
  it("says who a change reaches", () => {
    expect(reach("shared", "Downtown")).toBe("all locations");
    expect(reach("own", "Downtown")).toBe("Downtown only");
  });
});

describe("reading the lists", () => {
  it("splits active from archived", () => {
    const rows = [{ id: "a" }, { id: "b", archived: true }];
    expect(active(rows)).toEqual([{ id: "a" }]);
    expect(archived(rows)).toEqual([{ id: "b", archived: true }]);
  });
  it("knows which part a category belongs to", () => {
    expect(inPart({}, "shared", "loc")).toBe(true);
    expect(inPart({ locationId: "loc" }, "shared", "loc")).toBe(false);
    expect(inPart({ locationId: "loc" }, "own", "loc")).toBe(true);
    expect(inPart({ locationId: "other" }, "own", "loc")).toBe(false);
  });
  it("searches names and descriptions, every word", () => {
    const item = { name: "Jhol momo", description: "In a sesame broth" };
    expect(matches(item, "momo broth")).toBe(true);
    expect(matches(item, "MOMO")).toBe(true);
    expect(matches(item, "momo pork")).toBe(false);
  });
  it("quotes a record's version for If-Match", () => {
    expect(versionTag({ version: 3 })).toBe('"3"');
    expect(versionTag({})).toBeUndefined();
  });
});

describe("a typed price", () => {
  it("is sent with two decimals", () => {
    expect(typedPrice("12")).toBe("12.00");
    expect(typedPrice(" $12.5 ")).toBe("12.50");
  });
  it("is refused when it is not an amount", () => {
    for (const text of ["", "abc", "-1", "1.234", "1,50"])
      expect(typedPrice(text)).toBeUndefined();
  });
});

describe("a refusal", () => {
  it("is told by its code", () => {
    expect(menuProblem(problem(409, "ITEM_ORDER_MISMATCH"))).toContain(
      "Move it again",
    );
    expect(menuProblem(problem(422, "MENU_LIMIT_REACHED"))).toContain("full");
    expect(menuProblem(problem(422, "CATEGORY_ARCHIVED"))).toContain(
      "Restore it first",
    );
    expect(menuProblem(problem(412, "PRECONDITION_FAILED"))).toContain(
      "Someone else",
    );
    expect(menuProblem(problem(403, "FORBIDDEN"))).toContain("owner");
  });
  it("falls back to the admin's usual words", () => {
    expect(menuProblem(new Error("offline"))).toContain(
      "Can’t reach the server",
    );
  });
});
