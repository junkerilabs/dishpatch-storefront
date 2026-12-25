import type { ThemeInput } from "../schema";

export const comal: ThemeInput = {
  id: "comal",
  name: "Comal",
  mode: "light",
  light: {
    bg: "#FFF4DC",
    alt: "#FFE7B8",
    card: "#FFFFFF",
    ink: "#23120B",
    mut: "#6A4E40",
    pri: "#D81B60",
    on: "#FFFFFF",
    acc: "#FFB400",
    onacc: "#23120B",
    line: "#23120B24",
    slot: "#F6DFB4",
  },
  dark: {
    bg: "#1C0F1E",
    alt: "#261529",
    card: "#2E1A31",
    ink: "#FFF4DC",
    mut: "#CDB7C4",
    pri: "#FF4F8E",
    on: "#1C0F1E",
    acc: "#FFB400",
    onacc: "#23120B",
    line: "#FFF4DC2B",
    slot: "#3A2240",
  },
  type: {
    display: {
      family: "'Bowlby One',sans-serif",
      weight: "400",
      tracking: ".005em",
      leading: "1",
      letterWidth: 0.73,
    },
    body: "'Karla Variable', Karla, sans-serif",
    h1: "clamp(44px,7.400cqi,108px)",
    h2: "clamp(30px,4.200cqi,56px)",
    logo: "30px",
  },
  radius: {
    base: "28px",
    button: "999px",
    picture: "28px 28px 28px 6px",
    plus: "50%",
  },
  emphasis: "var(--sf-acc)",
  decor: {
    top: {
      height: "18px",
      background:
        "conic-gradient(from 135deg at 50% 0,var(--sf-pri) 90deg,#0000 0) 0 0/60px 18px repeat-x,conic-gradient(from 135deg at 50% 0,var(--sf-acc) 90deg,#0000 0) 20px 0/60px 18px repeat-x,conic-gradient(from 135deg at 50% 0,#0E8F86 90deg,#0000 0) 40px 0/60px 18px repeat-x",
    },
    heroGradient:
      "radial-gradient(120% 90% at 78% 40%,#C2185B 0%,#5A0F3A 55%,#23091F 100%)",
    board: "#F4E6D2",
  },
  layout: {
    hero: "bleed",
    featured: "square",
    spotlight: "bleed",
  },
};
