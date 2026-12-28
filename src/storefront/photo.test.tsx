import { render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Photo } from "./photo";

const host = "https://pictures.example.com";
const draw = (src: string) =>
  render(<Photo src={src} alt="" sizes="108px" loading="lazy" className="x" />)
    .container.firstElementChild as HTMLImageElement;

afterEach(() => vi.unstubAllEnvs());

test("with resizing off, a photo is drawn from its own address as before", () => {
  vi.stubEnv("NEXT_PUBLIC_PHOTO_RESIZE_ORIGIN", "");
  expect(draw(`${host}/momo.jpg`).outerHTML).toBe(
    `<img loading="lazy" class="x" alt="" src="${host}/momo.jpg">`,
  );
});

test("with resizing on, a photo on the picture host comes through the image service in several widths", () => {
  vi.stubEnv("NEXT_PUBLIC_PHOTO_RESIZE_ORIGIN", host);
  const photo = draw(`${host}/momo.jpg`);
  const address = encodeURIComponent(`${host}/momo.jpg`);
  expect(photo.getAttribute("sizes")).toBe("108px");
  expect(photo.getAttribute("srcset")).toContain(
    `/_next/image?url=${address}&w=256&q=75 256w`,
  );
  expect(photo.getAttribute("src")).toMatch(/^\/_next\/image\?url=/);
  // What the page gave it stays as it was.
  expect(photo.getAttribute("loading")).toBe("lazy");
  expect(photo.className).toBe("x");
});

test("a picture on any other host, a drawing, and an address the image service refuses are left alone", () => {
  vi.stubEnv("NEXT_PUBLIC_PHOTO_RESIZE_ORIGIN", host);
  for (const src of [
    "https://elsewhere.example.com/momo.jpg",
    // The host's name at the start of another host's.
    `${host}.evil.example/momo.jpg`,
    `${host}/logo.svg`,
    `${host}/momo.jpg?v=2`,
  ]) {
    const photo = draw(src);
    expect(photo.getAttribute("src")).toBe(src);
    expect(photo.hasAttribute("srcset")).toBe(false);
  }
});

// The settings in next.config.ts, which decide whether the server resizes.
const settings = async (env: Record<string, string>) => {
  vi.resetModules();
  for (const name of ["PHOTO_RESIZE", "MEDIA_PUBLIC_ORIGIN", "VERCEL"])
    vi.stubEnv(name, env[name] ?? "");
  const { default: config } = await import("../../next.config");
  return {
    images: config.images,
    host: config.env?.NEXT_PUBLIC_PHOTO_RESIZE_ORIGIN,
  };
};
const off = { images: { unoptimized: true }, host: "" };

test("resizing is off unless it is asked for", async () => {
  expect(await settings({})).toEqual(off);
  expect(await settings({ MEDIA_PUBLIC_ORIGIN: host })).toEqual(off);
});

test("resizing is never on at Vercel", async () => {
  expect(
    await settings({
      PHOTO_RESIZE: "1",
      MEDIA_PUBLIC_ORIGIN: host,
      VERCEL: "1",
    }),
  ).toEqual(off);
});

test("when on, only the picture host may be fetched from", async () => {
  const on = await settings({ PHOTO_RESIZE: "1", MEDIA_PUBLIC_ORIGIN: host });
  expect(on.host).toBe(host);
  expect(on.images?.unoptimized).toBeUndefined();
  expect(on.images?.remotePatterns?.map(String)).toEqual([`${host}/**`]);
  expect(on.images).toMatchObject({
    localPatterns: [],
    formats: ["image/webp"],
    maximumRedirects: 0,
    dangerouslyAllowLocalIP: false,
  });
});

test("resizing needs the picture host named, and only one", async () => {
  for (const origin of [
    "",
    "*",
    "https://*.example.com",
    `${host}/path`,
    "http://pictures.example.com",
  ])
    await expect(
      settings({ PHOTO_RESIZE: "1", MEDIA_PUBLIC_ORIGIN: origin }),
    ).rejects.toThrow("MEDIA_PUBLIC_ORIGIN");
});
