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
}
