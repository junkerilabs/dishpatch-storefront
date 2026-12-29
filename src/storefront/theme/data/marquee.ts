import type { ThemeInput } from "../schema";

export const marquee: ThemeInput = {
  id: "marquee",
  name: "Marquee",
  mode: "light",
  light: {
    bg: "#F6F5F0",
    alt: "#ECEAE1",
    card: "#FFFFFF",
    ink: "#121212",
    mut: "#55534D",
    pri: "#D92B14",
    on: "#FFFFFF",
    acc: "#FFC83D",
    onacc: "#121212",
    line: "#1212121F",
    slot: "#DEDBD0",
  },
  dark: {
    bg: "#141210",
    alt: "#1C1916",
    card: "#221F1B",
    ink: "#F6F2E8",
    mut: "#B5AFA3",
    pri: "#F04A30",
    on: "#141210",
    acc: "#FFC83D",
    onacc: "#141210",
    line: "#F6F2E82E",
    slot: "#2B2722",
  },
  type: {
    display: {
      family: "Anton,sans-serif",
      weight: "400",
      transform: "uppercase",
      tracking: ".01em",
      leading: ".95",
    },
    body: "'Schibsted Grotesk Variable', 'Schibsted Grotesk', sans-serif",
    h1: "clamp(52px,8cqi,112px)",
    h2: "clamp(36px,5.200cqi,72px)",
    logo: "30px",
  },
  radius: {
    base: "10px",
    button: "8px",
    picture: "10px",
  },
  emphasis: "var(--sf-acc)",
  decor: {
    heroGradient:
      "radial-gradient(120% 90% at 80% 40%,#8A3212 0%,#2E150B 55%,#120907 100%)",
  },
  layout: {
    hero: "bleed",
    featured: "square",
    spotlight: "bleed",
    overHeader: "pill",
  },
};
