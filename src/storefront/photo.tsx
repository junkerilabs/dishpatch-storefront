import { getImageProps } from "next/image";
import type { ComponentProps } from "react";

/** Half the page beside words on a wide screen, the whole width on a phone. */
export const halfPage = "(min-width: 701px) 50vw, 100vw";

/**
 * A restaurant's photo. Where this server resizes photos (PHOTO_RESIZE, see
 * the README), a photo on the backend's picture host is asked for through
 * Next's image service, which sends a WebP no wider than the screen needs.
 * Any other picture, and every picture where resizing is off, is drawn from
 * its own address as it is.
 */
export function Photo({
  src,
  alt,
  sizes,
  ...rest
}: Omit<ComponentProps<"img">, "src" | "srcSet" | "sizes"> & {
  src: string;
  alt: string;
  /** How wide the photo is drawn, as the `sizes` of an `<img>`. */
  sizes: string;
}) {
  // Set by next.config.ts to the picture host, or to nothing when off.
  const host = process.env.NEXT_PUBLIC_PHOTO_RESIZE_ORIGIN;
  // The image service takes no drawing, and no address with a question in it.
  const resized =
    host && src.startsWith(`${host}/`) && !/\.svg$|[?#]/i.test(src)
      ? getImageProps({ src, alt: "", fill: true, sizes }).props
      : undefined;
  return (
    // biome-ignore lint/performance/noImgElement: the one place that draws a photo, resized where the server does that
    <img
      {...rest}
      alt={alt}
      sizes={resized?.sizes}
      srcSet={resized?.srcSet}
      src={resized?.src ?? src}
    />
  );
}
