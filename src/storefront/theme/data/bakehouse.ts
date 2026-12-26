import type { ThemeInput } from "../schema";

export const bakehouse: ThemeInput = {
  id: "bakehouse",
  name: "Bakehouse",
  mode: "light",
  light: {
    bg: "#FBF3E7",
    alt: "#F6E3D2",
    card: "#FFFDF8",
    ink: "#3A2216",
    // A shade darker than the design source (#7A5D4E), which falls just
    // short of readable where a photo is missing.
    mut: "#775A4B",
    pri: "#A8481F",
    on: "#FFF8EC",
    acc: "#F6D776",
    onacc: "#3A2216",
    line: "#3A221624",
    slot: "#EFDCC6",
  },
  dark: {
    bg: "#241812",
    alt: "#2D1F17",
    card: "#34241B",
    ink: "#FBF3E7",
    mut: "#CDB8A6",
    pri: "#E38A56",
    on: "#241812",
    acc: "#F6D776",
    onacc: "#3A2216",
    line: "#FBF3E72B",
    slot: "#40291D",
  },
  type: {
    display: {
      family: "'Young Serif',serif",
      weight: "400",
      tracking: "-.015em",
      leading: "1.040",
    },
    body: "'Instrument Sans Variable', sans-serif",
    h1: "clamp(42px,6.600cqi,96px)",
    h2: "clamp(30px,4cqi,52px)",
    logo: "24px",
  },
  radius: {
    base: "28px",
    button: "999px",
    picture: "999px 999px 18px 18px",
    hero: "999px 999px 24px 24px",
    gallery: "999px 999px 24px 24px",
    plus: "50%",
  },
  decor: {
    board: "#F4E6D2",
  },
  layout: {
    hero: "framed",
    featured: "square",
    spotlight: "inset",
  },
};
