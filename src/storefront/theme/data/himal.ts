import type { ThemeInput } from "../schema";

export const himal: ThemeInput = {
  id: "himal",
  name: "Himal",
  mode: "light",
  light: {
    bg: "#FFF8EC",
    alt: "#F6E9D2",
    card: "#FFFFFF",
    ink: "#2A1410",
    mut: "#6B4D43",
    pri: "#B3261E",
    on: "#FFFFFF",
    acc: "#F2B01E",
    onacc: "#2A1410",
    line: "#2A141024",
    slot: "#EEDDC2",
  },
  dark: {
    bg: "#1B0F12",
    alt: "#24151A",
    card: "#2C1A20",
    ink: "#FFF3E0",
    mut: "#D1B8AE",
    pri: "#F0563C",
    on: "#1B0F12",
    acc: "#F2B01E",
    onacc: "#2A1410",
    line: "#FFF3E02B",
    slot: "#38222A",
  },
  type: {
    display: {
      family: "'Yatra One', serif",
      weight: "400",
      tracking: "0",
      leading: "1.050",
    },
    body: "Mukta, sans-serif",
    h1: "clamp(44px,7cqi,100px)",
    h2: "clamp(30px,4.200cqi,56px)",
    logo: "30px",
  },
  radius: {
    base: "20px",
    button: "12px",
    picture: "20px",
    plus: "50%",
  },
  emphasis: "var(--sf-acc)",
  decor: {
    top: {
      height: "14px",
      background:
        "repeating-linear-gradient(90deg,#1F5FBF 0 56px,#FFFFFF 56px 112px,#C62828 112px 168px,#2E7D32 168px 224px,#F2B01E 224px 280px)",
    },
    heroGradient:
      "radial-gradient(120% 90% at 78% 40%,#9E2A1C 0%,#4A1512 55%,#1B0A0A 100%)",
    scrim: "linear-gradient(90deg,#000000D9 0%,#000000A3 50%,#00000026 84%)",
    board: "#F4E6D2",
  },
  layout: {
    hero: "bleed",
    featured: "square",
    spotlight: "bleed",
  },
};
