import type { ThemeInput } from "../schema";

export const dum: ThemeInput = {
  id: "dum",
  name: "Dum",
  mode: "dark",
  light: {
    bg: "#FBF3E2",
    alt: "#F3E4C6",
    card: "#FFFCF4",
    ink: "#171A3D",
    mut: "#555778",
    pri: "#A8330F",
    on: "#FFFFFF",
    acc: "#1B1F5C",
    onacc: "#FBE9C2",
    line: "#171A3D24",
    slot: "#EAD9B6",
  },
  dark: {
    bg: "#12143A",
    alt: "#191C49",
    card: "#202458",
    ink: "#FBEFD6",
    mut: "#C3C2DB",
    pri: "#F2A72B",
    on: "#12143A",
    acc: "#C8324B",
    onacc: "#FFF6E6",
    line: "#FBEFD62E",
    slot: "#2A2E68",
  },

  type: {
    display: {
      family: "'Eczar Variable',serif",
      weight: "700",
      tracking: "-.01em",
      leading: "1.040",
    },
    body: "'Karla Variable', Karla, sans-serif",
    h1: "clamp(44px,7cqi,102px)",
    h2: "clamp(30px,4.200cqi,56px)",
    logo: "30px",
  },
  radius: {
    base: "14px",
    button: "8px",
    picture: "14px",
    gallery: "999px 999px 14px 14px",
    plus: "8px",
  },
  emphasis: "#F2A72B",
  decor: {
    top: {
      height: "13px",
      background:
        "radial-gradient(circle at 13px 0,#F2A72B 12px,#0000 13px) 0 0/26px 13px repeat-x,#12143A",
    },
    heroGradient:
      "radial-gradient(120% 90% at 78% 40%,#3A2F8F 0%,#1A1B55 55%,#0A0B24 100%)",
    scrim: "linear-gradient(90deg,#000000D9 0%,#000000A3 50%,#00000026 84%)",
  },
  layout: { hero: "bleed", featured: "list", spotlight: "bleed" },
};
