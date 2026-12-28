import type { ThemeInput } from "../schema";

export const olea: ThemeInput = {
  id: "olea",
  name: "Olea",
  mode: "light",
  light: {
    bg: "#FBF7EF",
    alt: "#EFE8DA",
    card: "#FFFFFF",
    ink: "#10233B",
    mut: "#4F5D70",
    pri: "#1747C7",
    on: "#FFFFFF",
    acc: "#E2622B",
    onacc: "#1A0E08",
    line: "#10233B24",
    slot: "#E6DCC8",
  },
  dark: {
    bg: "#0C1A2E",
    alt: "#12233C",
    card: "#172B48",
    ink: "#F7F1E3",
    mut: "#B4C0D0",
    pri: "#7FA6FF",
    on: "#0C1A2E",
    acc: "#F07F47",
    onacc: "#1A0E08",
    line: "#F7F1E32B",
    slot: "#1D3454",
  },
  type: {
    display: {
      family: "Gloock,serif",
      weight: "400",
      tracking: "-.01em",
      leading: "1.020",
    },
    body: "'Hanken Grotesk Variable', sans-serif",
    h1: "clamp(46px,7.400cqi,108px)",
    h2: "clamp(32px,4.400cqi,60px)",
    logo: "34px",
  },
  radius: {
    base: "4px",
    button: "999px",
    picture: "4px",
    gallery: "999px 999px 4px 4px",
    plus: "50%",
  },
  emphasis: "#FFC79E",
  decor: {
    heroGradient:
      "radial-gradient(120% 90% at 78% 40%,#2B5BD0 0%,#12306F 55%,#0A1630 100%)",
  },
  layout: {
    hero: "bleed",
    featured: "tile",
    spotlight: "bleed",
    simpleFooter: "centered",
  },
};
