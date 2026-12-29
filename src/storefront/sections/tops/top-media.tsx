"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { Photo } from "@/storefront/photo";
import { Icon } from "../icons";

type Props = {
  mode: "STILL_PHOTO" | "CHANGING_PHOTOS" | "SILENT_VIDEO";
  images: string[];
  video?: string;
  className?: string;
  /** How wide the picture is drawn. The whole page, unless said. */
  sizes?: string;
  style?: React.CSSProperties;
  /** Drawn over the picture and under the controls, such as a scrim. */
  children?: ReactNode;
  /** Where the controls sit inside the picture. */
  controlsClassName?: string;
};

/** How long each photo stays before the next one fades in. */
export const slideSeconds = 5;

const cover = "absolute inset-0 size-full object-cover";
const pill =
  "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-[#FFFFFF99] bg-[#00000059] py-0 pr-3.5 pl-2.5 font-semibold text-[14px] text-white";
const round =
  "inline-flex size-10 cursor-pointer items-center justify-center rounded-full border border-[#FFFFFF99] bg-[#00000059] p-0 text-white";

/** Undefined until the browser has been asked. Nothing moves before then. */
function useLessMotion() {
  const [less, setLess] = useState<boolean>();
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setLess(query.matches);
    const change = () => setLess(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  return less;
}

/** A slow or data-saving connection, where a video should not load by itself. */
function savesData() {
  const connection = (
    navigator as { connection?: { saveData?: boolean; effectiveType?: string } }
  ).connection;
  return (
    connection?.saveData === true ||
    ["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? "")
  );
}

/**
 * The picture at the top of the home page: one photo, photos that change, or
 * a silent video. Movement can always be paused, and never starts for a
 * guest who asked their device for less motion.
 */
export function TopMedia(props: Props) {
  const { mode, images, video, className = "", style, children } = props;
  const sizes = props.sizes ?? "100vw";
  const lessMotion = useLessMotion();
  const controls = `absolute z-10 ${props.controlsClassName ?? "right-3.5 bottom-3.5"}`;
  const frame = `sf-slot ${className}`;

  if (mode === "SILENT_VIDEO" && video)
    return (
      <Video
        video={video}
        poster={images[0]}
        lessMotion={lessMotion}
        frame={frame}
        sizes={sizes}
        style={style}
        controls={controls}
      >
        {children}
      </Video>
    );
  if (mode === "CHANGING_PHOTOS" && images.length > 1)
    return (
      <Slides
        images={images}
        lessMotion={lessMotion}
        frame={frame}
        sizes={sizes}
        style={style}
        controls={controls}
      >
        {children}
      </Slides>
    );
  return (
    <div className={frame} style={style}>
      {images[0] && (
        <Photo
          sizes={sizes}
          src={images[0]}
          alt=""
          fetchPriority="high"
          decoding="async"
          className={cover}
        />
      )}
      {children}
    </div>
  );
}

type Part = {
  lessMotion: boolean | undefined;
  frame: string;
  sizes: string;
  style?: React.CSSProperties;
  controls: string;
  children?: ReactNode;
};

function Slides({
  images,
  lessMotion,
  frame,
  sizes,
  style,
  controls,
  children,
}: Part & { images: string[] }) {
  const [shown, setShown] = useState(0);
  const [paused, setPaused] = useState(false);
  const moving = !paused && lessMotion === false;

  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(
      () => setShown((now) => (now + 1) % images.length),
      slideSeconds * 1000,
    );
    return () => clearInterval(timer);
  }, [moving, images.length]);

  const step = (by: number) =>
    setShown((now) => (now + by + images.length) % images.length);

  return (
    // biome-ignore lint/a11y/useSemanticElements: a carousel is a labelled group, and a fieldset would add a form's meaning
    <div
      role="group"
      aria-roledescription="carousel"
      aria-label="Photos of the restaurant"
      className={frame}
      style={style}
    >
      {images.map((src, index) => (
        <Photo
          sizes={sizes}
          key={src}
          src={src}
          alt=""
          // Only the first photo is needed to show the page.
          fetchPriority={index === 0 ? "high" : "low"}
          loading={index === 0 ? "eager" : "lazy"}
          decoding="async"
          className={`${cover} transition-opacity duration-700 motion-reduce:transition-none ${index === shown ? "opacity-100" : "opacity-0"}`}
        />
      ))}
      {children}
      <span
        className={`${controls} inline-flex items-center gap-1.5 rounded-full bg-[#00000059] p-1.5`}
      >
        <span className="sr-only" aria-live="polite">
          Photo {shown + 1} of {images.length}
        </span>
        <button
          type="button"
          className={round}
          aria-label="Previous photo"
          onClick={() => step(-1)}
        >
          <Icon name="prev" size={18} />
        </button>
        <button
          type="button"
          className={round}
          aria-label={moving ? "Pause photos" : "Play photos"}
          onClick={() => setPaused(moving)}
          // Less motion was asked for: the photos change only by hand.
          disabled={lessMotion !== false}
        >
          <Icon name={moving ? "pause" : "play"} size={18} />
        </button>
        <button
          type="button"
          className={round}
          aria-label="Next photo"
          onClick={() => step(1)}
        >
          <Icon name="next" size={18} />
        </button>
      </span>
    </div>
  );
}

function Video({
  video,
  poster,
  lessMotion,
  frame,
  sizes,
  style,
  controls,
  children,
}: Part & { video: string; poster?: string }) {
  const player = useRef<HTMLVideoElement>(null);
  // The file is not asked for until the guest's connection and motion
  // setting allow it, or the guest presses Play.
  const [load, setLoad] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (lessMotion === false && !savesData()) setLoad(true);
  }, [lessMotion]);

  useEffect(() => {
    const element = player.current;
    if (!element || !load) return;
    if (lessMotion) element.pause();
    else element.play().catch(() => setPlaying(false));
  }, [load, lessMotion]);

  function toggle() {
    const element = player.current;
    if (!load || !element) return setLoad(true);
    if (element.paused) element.play().catch(() => setPlaying(false));
    else element.pause();
  }

  return (
    <div className={frame} style={style}>
      {load ? (
        <video
          ref={player}
          src={video}
          poster={poster}
          muted
          loop
          playsInline
          preload="metadata"
          // No words are spoken and nothing is shown that the page does not say.
          aria-hidden="true"
          tabIndex={-1}
          className={cover}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />
      ) : (
        poster && (
          <Photo
            sizes={sizes}
            src={poster}
            alt=""
            fetchPriority="high"
            decoding="async"
            className={cover}
          />
        )
      )}
      {children}
      <button
        type="button"
        // In a frame narrower than its words, the icon is what stays in view.
        className={`${controls} ${pill} max-w-[calc(100%-8px)] overflow-hidden whitespace-nowrap [&>svg]:shrink-0`}
        onClick={toggle}
      >
        <Icon name={playing ? "pause" : "play"} size={18} />
        {playing ? "Pause video" : "Play video"}
      </button>
    </div>
  );
}
