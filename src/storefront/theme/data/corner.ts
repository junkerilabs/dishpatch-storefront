import type { ThemeInput } from "../schema";

export const corner: ThemeInput = {
  id: "corner",
  name: "Corner",
  mode: "light",
  light: {
    bg: "#FFFBF2",
    alt: "#F4ECD9",
    card: "#FFFFFF",
    ink: "#1E1A16",
    mut: "#5E564B",
    pri: "#C8201C",
    on: "#FFFFFF",
    acc: "#1F6B3A",
    onacc: "#FFFFFF",
    line: "#1E1A1626",
    slot: "#EBE0C8",
  },
  dark: {
    bg: "#171310",
    alt: "#201A16",
    card: "#27201B",
    ink: "#FFF6E3",
    mut: "#C4B8A3",
    pri: "#F0483F",
    on: "#171310",
    acc: "#2E9B57",
    onacc: "#0E1F14",
    line: "#FFF6E62E",
    slot: "#2E2620",
  },
  type: {
    display: {
      family: "'Alfa Slab One', serif",
      weight: "400",
      tracking: ".005em",
      leading: "1.020",
      letterWidth: 0.66,
    },
    body: "'Libre Franklin Variable', 'Libre Franklin', sans-serif",
    h1: "clamp(38px,6cqi,84px)",
    h2: "clamp(28px,3.800cqi,50px)",
    logo: "28px",
  },
  radius: {
    base: "12px",
    button: "8px",
    picture: "10px",
    hero: "12px",
  },
  decor: {
    top: {
      height: "16px",
      background:
        "repeating-linear-gradient(90deg,var(--sf-pri) 0 28px,var(--sf-card) 28px 56px)",
    },
    bottom: {
      height: "16px",
      background:
        "repeating-linear-gradient(90deg,var(--sf-pri) 0 28px,var(--sf-card) 28px 56px)",
    },
  },
  layout: {
    hero: "framed",
    featured: "tile",
    spotlight: "inset",
  },
};
