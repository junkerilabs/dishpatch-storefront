import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { scriptLetters, themeScriptFontsHref } from "./fonts";
import { ScriptFonts } from "./script-fonts";

const href = "/theme-fonts/kaito-scripts.css";
const links = () => document.head.querySelectorAll(`link[href="${href}"]`);

afterEach(() => {
  for (const link of links()) link.remove();
});

describe("the stylesheet for Japanese and Chinese letters", () => {
  it("exists for the themes whose fonts have them, and no other", () => {
    expect(themeScriptFontsHref("KAITO")).toBe(href);
    expect(themeScriptFontsHref("LANTERN")).toBe(
      "/theme-fonts/lantern-scripts.css",
    );
    expect(themeScriptFontsHref("HIMAL")).toBeUndefined();
    // Devanagari and Vietnamese are single files in the main stylesheet.
    expect(themeScriptFontsHref("TAMARIND")).toBeUndefined();
    expect(themeScriptFontsHref("SAIGON")).toBeUndefined();
  });

  it.each(["サーモン握り", "麻婆豆腐", "寿司 Sushi", "ラーメン"])(
    "is wanted for %s",
    (text) => expect(scriptLetters.test(text)).toBe(true),
  );

  it.each([
    "Salmon nigiri",
    "Phở bò tái nạm",
    "Jalapeño",
    "पनीर टिक्का",
    "$12.50 · 1 × 2",
  ])("is not wanted for %s", (text) =>
    expect(scriptLetters.test(text)).toBe(false),
  );

  it("is left out of a page without such letters", () => {
    render(
      <>
        <p>Salmon nigiri</p>
        <ScriptFonts href={href} />
      </>,
    );
    expect(links()).toHaveLength(0);
  });

  it("is added once on a page with such letters", () => {
    const page = (
      <>
        <p>サーモン握り Salmon nigiri</p>
        <ScriptFonts href={href} />
      </>
    );
    const { rerender } = render(page);
    rerender(page);
    expect(links()).toHaveLength(1);
  });

  it("is added when such letters arrive later", async () => {
    const { rerender } = render(
      <>
        <p>Loading the menu</p>
        <ScriptFonts href={href} />
      </>,
    );
    expect(links()).toHaveLength(0);
    rerender(
      <>
        <p>麻婆豆腐 Mapo tofu</p>
        <ScriptFonts href={href} />
      </>,
    );
    await waitFor(() => expect(links()).toHaveLength(1));
  });
});
