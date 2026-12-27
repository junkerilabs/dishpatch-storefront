// Builds public/theme-fonts from the font packages: one stylesheet per theme and
// the font files it names. Runs after every install, so nothing here is
// committed and a build never fetches a font.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// Node runs the list as it is. A plain import would need its ".ts" spelled
// out, which the project's TypeScript settings do not allow.
const list = new URL("../src/storefront/theme/fonts.ts", import.meta.url);
const {
  themeFonts,
  themeScriptFonts,
}: {
  themeFonts: Record<string, string[]>;
  themeScriptFonts: Record<string, string[]>;
} = await import(list.href);
const require = createRequire(import.meta.url);
const out = path.resolve(import.meta.dirname, "../public/theme-fonts");

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, "files"), { recursive: true });

// One stylesheet per theme, and one more for a theme with Japanese or Chinese.
const stylesheets = [
  ...Object.entries(themeFonts).map(
    ([theme, sheets]) => [theme.toLowerCase(), sheets] as const,
  ),
  ...Object.entries(themeScriptFonts).map(
    ([theme, sheets]) => [`${theme.toLowerCase()}-scripts`, sheets] as const,
  ),
];
const preloads: Record<string, string[]> = {};
for (const [sheetName, sheets] of stylesheets) {
  const css = sheets.map((sheet) => {
    const file = require.resolve(sheet);
    // "@fontsource/mukta" from "@fontsource/mukta/400.css"
    const name = sheet.split("/").slice(0, 2).join("/");
    const root = file.slice(0, file.lastIndexOf(name) + name.length);
    const { version } = JSON.parse(
      fs.readFileSync(path.join(root, "package.json"), "utf8"),
    );
    // The version is part of the address, so browsers may keep a file for good.
    const folder = `${name.replace("@", "").replace("/", "-")}@${version}`;
    fs.mkdirSync(path.join(out, "files", folder), { recursive: true });
    return fs
      .readFileSync(file, "utf8")
      .replaceAll(/url\(\.\/files\/([\w.-]+)\)/g, (_, font: string) => {
        fs.copyFileSync(
          path.join(path.dirname(file), "files", font),
          path.join(out, "files", folder, font),
        );
        return `url(/theme-fonts/files/${folder}/${font})`;
      });
  });
  fs.writeFileSync(path.join(out, `${sheetName}.css`), css.join("\n"));
  if (!sheetName.endsWith("-scripts"))
    preloads[sheetName] = firstFonts(css.join("\n"));
}
// The list is read by the page's head. It is written beside the code that
// reads it, and like the fonts it is never committed.
fs.writeFileSync(
  new URL("../src/storefront/theme/font-preloads.json", import.meta.url),
  `${JSON.stringify(preloads, null, 2)}\n`,
);

/**
 * The few font files a page's first screen is drawn with: the plain Latin
 * file of each family, upright, in its regular weight and its bold one (a
 * variable font is one file for every weight). The page asks for these at
 * once, so the text is drawn in its own font from the start and does not
 * move when the font arrives.
 */
function firstFonts(css: string) {
  const faces = [...css.matchAll(/@font-face\s*{([^}]+)}/g)]
    .map(([, body = ""]) => {
      const file = /url\((\/theme-fonts\/[^)]+\.woff2)\)/.exec(body)?.[1];
      return {
        family: /font-family:\s*([^;]+);/.exec(body)?.[1]?.trim() ?? "",
        upright: /font-style:\s*normal/.test(body),
        weight: /font-weight:\s*([^;]+);/.exec(body)?.[1]?.trim() ?? "400",
        // A file for one range of letters says so in its range, or, when a
        // stylesheet holds one range only, in its name.
        latin: body.includes("unicode-range")
          ? /unicode-range:\s*U\+0000-00FF/.test(body)
          : /-latin-\d/.test(file ?? ""),
        file,
      };
    })
    .filter((face) => face.latin && face.file);
  const families = [...new Set(faces.map((face) => face.family))];
  return families
    .flatMap((family) => {
      // A family drawn only slanted, such as Forno's headings, is taken as
      // it is; any other is taken upright.
      const all = faces.filter((face) => face.family === family);
      const own = all.some((face) => face.upright)
        ? all.filter((face) => face.upright)
        : all;
      // "100 900" is a variable font; otherwise one file a weight.
      const wanted = own.filter(
        (face, index) =>
          face.weight.includes(" ") ||
          face.weight === "400" ||
          face.weight === "700" ||
          (index === 0 && !own.some((one) => one.weight === "400")) ||
          (own.length === 1 && index === 0),
      );
      return (wanted.length > 0 ? wanted : own.slice(0, 1)).map(
        (face) => face.file as string,
      );
    })
    .slice(0, 4);
}
