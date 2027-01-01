import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { platformName, platformWordmark, poweredBy } from "./platform";

/** Every source file a person's page is built from. */
function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory())
      return path.endsWith(join("api", "generated")) ? [] : sources(path);
    return /\.(ts|tsx|css)$/.test(entry.name) && !/\.test\./.test(entry.name)
      ? [path]
      : [];
  });
}

/** Without comments, which may still name the code's own project. */
const code = (path: string) =>
  readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/.*$/gm, "");

test("the platform is called Heyord", () => {
  expect(platformName).toBe("Heyord");
  expect(platformWordmark).toBe("heyord");
  expect(poweredBy).toBe("Powered by Heyord");
});

test("no page shows an old name", () => {
  // Lower-case storage keys and channel names are code names and stay.
  const old = /Dishpatch|>\s*dishpatch\s*<|Coneeko(?! KDS)/;
  expect(sources("src").filter((path) => old.test(code(path)))).toEqual([]);
});

test("the name is written in one file", () => {
  expect(sources("src").filter((path) => /heyord/i.test(code(path)))).toEqual([
    join("src", "lib", "platform.ts"),
  ]);
});
