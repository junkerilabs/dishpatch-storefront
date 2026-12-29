import type { SiteTheme } from "@/api/generated/model/siteTheme";
import { type Theme, themeSchema } from "./schema";

/**
 * The themes this version can draw, by the backend's name for them. Each one
 * loads only when a restaurant uses it.
 */
const themes = {
  HIMAL: () => import("./data/himal").then((m) => m.himal),
  CORNER: () => import("./data/corner").then((m) => m.corner),
  TABLE: () => import("./data/table").then((m) => m.table),
  MARQUEE: () => import("./data/marquee").then((m) => m.marquee),
  STACK: () => import("./data/stack").then((m) => m.stack),
  SMOKE: () => import("./data/smoke").then((m) => m.smoke),
  FORNO: () => import("./data/forno").then((m) => m.forno),
  COMAL: () => import("./data/comal").then((m) => m.comal),
  SAIGON: () => import("./data/saigon").then((m) => m.saigon),
  KAITO: () => import("./data/kaito").then((m) => m.kaito),
  TAMARIND: () => import("./data/tamarind").then((m) => m.tamarind),
  LANTERN: () => import("./data/lantern").then((m) => m.lantern),
  PANTRY: () => import("./data/pantry").then((m) => m.pantry),
  BAKEHOUSE: () => import("./data/bakehouse").then((m) => m.bakehouse),
  SPROUT: () => import("./data/sprout").then((m) => m.sprout),
  DETOUR: () => import("./data/detour").then((m) => m.detour),
  OLEA: () => import("./data/olea").then((m) => m.olea),
  TIFFIN: () => import("./data/tiffin").then((m) => m.tiffin),
  DUM: () => import("./data/dum").then((m) => m.dum),
  CHOWK: () => import("./data/chowk").then((m) => m.chowk),
} satisfies Partial<Record<SiteTheme, unknown>>;

export type ThemeName = keyof typeof themes;
export const themeNames = Object.keys(themes) as ThemeName[];
export const defaultThemeName: ThemeName = "HIMAL";

export function isThemeName(name: unknown): name is ThemeName {
  return typeof name === "string" && Object.hasOwn(themes, name);
}

/** The theme with that name, with its defaults filled in. */
export async function loadTheme(name: ThemeName): Promise<Theme> {
  return themeSchema.parse(await themes[name]());
}
