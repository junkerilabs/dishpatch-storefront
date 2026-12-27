import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import preloads from "./font-preloads.json";
import { themeFonts } from "./fonts";

const list: Record<string, string[]> = preloads;

it("names a few first-screen fonts for every theme, and each file is there", () => {
  for (const theme of Object.keys(themeFonts)) {
    const files = list[theme.toLowerCase()] ?? [];
    expect(files.length, theme).toBeGreaterThan(0);
    // More than a few would crowd out the page itself on a slow line.
    expect(files.length, theme).toBeLessThanOrEqual(4);
    for (const file of files) {
      expect(file).toMatch(/^\/theme-fonts\/files\/.+-latin-.+\.woff2$/);
      expect(
        fs.existsSync(path.join(process.cwd(), "public", file)),
        file,
      ).toBe(true);
    }
  }
});
