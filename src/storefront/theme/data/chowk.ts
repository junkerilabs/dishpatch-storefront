import type { ThemeInput } from "../schema";

export const chowk: ThemeInput = {
  id: "chowk",
  name: "Chowk",
  mode: "light",
  light: {
    bg: "#FFFCF7",
    alt: "#FFF1DE",
    card: "#FFFFFF",
    ink: "#0B0B5C",
    mut: "#4B4E80",
    pri: "#0E7A06",
    on: "#FFFFFF",
    acc: "#FF9933",
    onacc: "#0B0B5C",
    line: "#0B0B5C24",
    slot: "#DFF0DA",
  },
  dark: {
    bg: "#07074A",
    alt: "#0D0D5C",
    card: "#14146B",
    ink: "#FFFBF2",
    mut: "#C2C4E8",
    pri: "#FF9933",
    on: "#07074A",
    acc: "#138808",
    onacc: "#FFFFFF",
    line: "#FFFBF22B",
    slot: "#1D1D7A",
  },

  type: {
    display: {
      family: "'Baloo 2 Variable',sans-serif",
      weight: "800",
      tracking: "-.015em",
      leading: "1",
    },
    body: "'Albert Sans Variable', sans-serif",
    h1: "clamp(44px,7cqi,100px)",
    h2: "clamp(30px,4.200cqi,56px)",
    logo: "32px",
  },
  radius: {
    base: "28px",
    button: "999px",
    picture: "24px",
    hero: "36px",
    plus: "50%",
  },
  decor: {
    top: {
      height: "47px",
      background: "url(/theme-art/chowk/border-top.svg) 0 0/72px 47px repeat-x",
    },
    bottom: {
      height: "122px",
      background:
        "url(/theme-art/chowk/border-bottom.svg) 0 0/96px 122px repeat-x",
    },
    art: {
      hero: "url(/theme-art/chowk/mandala.svg) left clamp(-210px,-16cqi,-150px) top -110px/clamp(260px,36cqi,460px) no-repeat,url(/theme-art/chowk/mandala.svg) right clamp(-190px,-15cqi,-100px) top clamp(240px,calc(420px - 14cqi),380px)/clamp(280px,40cqi,520px) no-repeat",
      band: "url(/theme-art/chowk/lotus-on-band.svg)",
      offer: "url(/theme-art/chowk/lotus-on-main.svg)",
      strip: {
        top: {
          height: "45px",
          background:
            "url(/theme-art/chowk/leaf-band.svg) 0 0/72px 45px repeat-x",
        },
        padding: "17px 0 13px",
        bottom: { height: "5px", background: "#0B0B5C" },
      },
    },
  },
  layout: { hero: "framed", featured: "round", spotlight: "inset" },
};
