import type { ThemeInput } from "../schema";

export const forno: ThemeInput = {
  id: "forno",
  name: "Forno",
  mode: "light",
  light: {
    bg: "#FBF1DF",
    alt: "#F3E4CB",
    card: "#FFFFFF",
    ink: "#2A1410",
    mut: "#6B544B",
    pri: "#C92F1B",
    on: "#FFF7EA",
    acc: "#1F5A3A",
    onacc: "#F4F1DE",
    line: "#2A141026",
    slot: "#EBDCC3",
  },
  dark: {
    bg: "#1D0F0C",
    alt: "#25140F",
    card: "#2A1814",
    ink: "#FBF1DF",
    mut: "#C7B3A3",
    pri: "#EE4B33",
    on: "#1D0F0C",
    acc: "#1F5A3A",
    onacc: "#F4F1DE",
    line: "#FBF1DF2E",
    slot: "#3A241E",
  },
  type: {
    display: {
      family: "'Fraunces Variable',Fraunces,serif",
      weight: "800",
      style: "italic",
      variation: '"SOFT" 100',
      tracking: "-.02em",
      leading: ".95",
    },
    body: "'Figtree Variable', Figtree, sans-serif",
    h1: "clamp(52px,8.400cqi,120px)",
    h2: "clamp(36px,5cqi,66px)",
    logo: "36px",
  },
  radius: {
    base: "28px",
    button: "999px",
    picture: "50%",
    hero: "50%",
    plus: "50%",
  },
  decor: {
    top: {
      height: "20px",
      background:
        "repeating-conic-gradient(var(--sf-pri) 0 25%,var(--sf-bg) 0 50%) 0 0/20px 20px",
    },
    bottom: {
      height: "20px",
      background:
        "repeating-conic-gradient(var(--sf-pri) 0 25%,var(--sf-bg) 0 50%) 0 0/20px 20px",
    },
  },
  layout: {
    hero: "split",
    featured: "round",
    spotlight: "inset",
    flipStory: true,
  },
};
