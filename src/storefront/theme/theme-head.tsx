import { themeCss, themeVariables } from "./css";
import { themeFontsHref } from "./fonts";
import { loadTheme, type ThemeName } from "./index";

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
  return (
    <>
      <link rel="stylesheet" href={themeFontsHref(name)} />
      <style>{themeCss(variables)}</style>
    </>
  );
}
