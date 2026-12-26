import type { ThemeInput } from "../schema";

export const lantern: ThemeInput = {
  id: "lantern",
  name: "Lantern",
  mode: "light",
  light: {
    bg: "#FDF4E7",
    alt: "#F5E6CF",
    card: "#FFFFFF",
    ink: "#241010",
    mut: "#6A4B44",
    pri: "#C1121F",
    on: "#FFFFFF",
    acc: "#E0A82E",
    onacc: "#241010",
    line: "#24101024",
    slot: "#EFDDBF",
  },
  dark: {
    bg: "#1A0A0A",
    alt: "#241010",
    card: "#2D1515",
    ink: "#FDF0DC",
    mut: "#D3B5A6",
    pri: "#FF5A4D",
    on: "#1A0A0A",
    acc: "#E0A82E",
    onacc: "#241010",
    line: "#FDF0DC2B",
    slot: "#3A1C1A",
  },
  type: {
    display: {
      family: "'DM Serif Display','Noto Serif SC',serif",
      weight: "400",
      tracking: "-.005em",
      leading: "1.040",
    },
    body: "'Figtree Variable', Figtree, sans-serif",
    h1: "clamp(36px,5.600cqi,74px)",
    h2: "clamp(30px,4.200cqi,56px)",
    logo: "30px",
  },
  radius: {
    base: "14px",
    button: "8px",
    picture: "50%",
    plus: "50%",
  },
  decor: {
    board: "#3A1512",
  },
  layout: {
    hero: "type",
    featured: "round",
    spotlight: "inset",
  },
};
