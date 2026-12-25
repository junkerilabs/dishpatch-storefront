import { themeCss, themeVariables } from "./css";
import { themeFontsHref, themeScriptFontsHref } from "./fonts";
import { loadTheme, type ThemeName } from "./index";
import { ScriptFonts } from "./script-fonts";

/**
 * Puts one theme on the page: its values as CSS variables, and its fonts.
 * A brand colour that had to be changed to stay readable is logged.
 */
export async function ThemeHead({
  name,
  brandColour,
}: {
  name: ThemeName;
  brandColour?: string;
}) {
  const theme = await loadTheme(name);
  const { variables, adjustments } = themeVariables(theme, brandColour);
  for (const change of adjustments)
    console.warn(
      `Brand colour adjusted in theme ${theme.id}: ${change.role} ${change.from} -> ${change.to} (${change.reason})`,
    );
  const scriptFonts = themeScriptFontsHref(name);
  return (
    <>
      {/* React moves both to the head and holds the page back until the
          fonts' stylesheet is in, so the theme never arrives late. */}
      <link rel="stylesheet" href={themeFontsHref(name)} precedence="theme" />
      <style
        href={`theme-${theme.id}-${variables["--sf-pri"]}`}
        precedence="theme"
      >
        {themeCss(variables)}
      </style>
      {scriptFonts && <ScriptFonts href={scriptFonts} />}
    </>
  );
}
