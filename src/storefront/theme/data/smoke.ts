import type { ThemeInput } from "../schema";

export const smoke: ThemeInput = {
  id: "smoke",
  name: "Smoke",
  mode: "dark",
  light: {
    bg: "#F3E6CE",
    alt: "#E9D8B8",
    card: "#FFF8EA",
    ink: "#1D150F",
    mut: "#5D4E3D",
    pri: "#A83A12",
    on: "#FFFFFF",
    acc: "#1D150F",
    onacc: "#F2C14E",
    line: "#1D150F2B",
    slot: "#DECBA6",
  },
  dark: {
    bg: "#16110D",
    alt: "#1F1812",
    card: "#261D16",
    ink: "#F6E9D3",
    mut: "#C2AE93",
    pri: "#E0611F",
    on: "#16110D",
    acc: "#F2C14E",
    onacc: "#16110D",
    line: "#F6E9D32E",
    slot: "#2D2219",
  },
  type: {
    display: {
      family: "'Holtwood One SC',serif",
      weight: "400",
      tracking: ".01em",
      leading: "1.080",
      letterWidth: 0.88,
    },
    body: "'Work Sans Variable', 'Work Sans', sans-serif",
    h1: "clamp(30px,5cqi,70px)",
    h2: "clamp(22px,3.200cqi,42px)",
    logo: "24px",
  },
  radius: {
    base: "4px",
    button: "4px",
    picture: "4px",
    plus: "4px",
  },
  emphasis: "var(--sf-acc)",
  decor: {
    heroGradient:
      "radial-gradient(120% 90% at 78% 40%,#8A3A12 0%,#32160B 55%,#120A06 100%)",
  },
  layout: {
    hero: "bleed",
    featured: "list",
    spotlight: "bleed",
    overHeader: "pill",
  },
};
