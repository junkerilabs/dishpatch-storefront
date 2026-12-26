import type { ThemeInput } from "../schema";

export const tamarind: ThemeInput = {
  id: "tamarind",
  name: "Tamarind",
  mode: "dark",
  light: {
    bg: "#FFF3DC",
    alt: "#FBE5BE",
    card: "#FFFBF2",
    ink: "#12292A",
    mut: "#51605C",
    pri: "#B8540A",
    on: "#FFF8EA",
    acc: "#0E5556",
    onacc: "#FBEBD0",
    line: "#12292A26",
    slot: "#F1DDB5",
  },
  dark: {
    bg: "#0E2A2B",
    alt: "#123334",
    card: "#17403F",
    ink: "#FBEBD0",
    mut: "#B9C7BE",
    pri: "#F2A01D",
    on: "#0E2A2B",
    // The design source has #D7422B, which leaves badge text at 4.1 to 1.
    acc: "#CA3E28",
    onacc: "#FFF4E0",
    line: "#FBEBD02E",
    slot: "#1C4A49",
  },
  type: {
    display: {
      family: "'Rozha One',serif",
      weight: "400",
      tracking: ".005em",
      leading: "1.040",
    },
    body: "Hind, sans-serif",
    h1: "clamp(44px,7cqi,104px)",
    h2: "clamp(32px,4.400cqi,58px)",
    logo: "28px",
  },
  radius: {
    base: "18px",
    button: "10px",
    picture: "50%",
    plus: "50%",
  },
  emphasis: "#F2A01D",
  decor: {
    heroGradient:
      "radial-gradient(120% 90% at 78% 40%,#1F6A66 0%,#0E2A2B 58%,#071717 100%)",
    board: "#F4E6D2",
  },
  layout: {
    hero: "bleed",
    featured: "round",
    spotlight: "bleed",
  },
};
