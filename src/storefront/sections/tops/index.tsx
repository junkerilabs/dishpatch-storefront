import { halfPage } from "@/storefront/photo";
import { openLine } from "@/storefront/site/location-lines";
import { pages } from "@/storefront/site/pages";
import type { Site, TopProps } from "../types";
import { TopMedia } from "./top-media";

/** One of up to three frames side by side, none much wider than 420 px. */
const frameSizes = "(min-width: 701px) 420px, 50vw";

type Mode = "STILL_PHOTO" | "CHANGING_PHOTOS" | "SILENT_VIDEO";

/** A round photo has no corner to put its buttons in: bottom, in the middle. */
const insideRound = "bottom-[7%] left-1/2 -translate-x-1/2";

/** Pickup and delivery, each only if this location offers it. */
function OrderButtons({ site, second }: { site: Site; second: "p" | "o" }) {
  const { location } = site;
  const pickup = location?.acceptsPickup === true;
  const delivery = location?.acceptsDelivery === true;
  if (!pickup && !delivery)
    return (
      <a className="sf-btn sf-btn-p" href={pages.menu}>
        View the menu
      </a>
    );
  return (
    <>
      {pickup && (
        <a className="sf-btn sf-btn-p" href={`${pages.menu}?order=pickup`}>
          Order pickup
        </a>
      )}
      {delivery && (
        <a
          className={`sf-btn ${pickup && second === "o" ? "sf-btn-o" : "sf-btn-p"}`}
          href={`${pages.menu}?order=delivery`}
        >
          Order delivery
        </a>
      )}
    </>
  );
}

function OpenLine({ site }: { site: Site }) {
  const open = openLine(site.location, site.now);
  if (!open) return null;
  return (
    <span className={open.open ? "sf-open" : "sf-open sf-closed"}>
      {open.text}
    </span>
  );
}

/** A full-width photo with the header and the headline on it. */
function BleedTop({ site, Header, mode }: TopProps & { mode: Mode }) {
  const { top } = site.config.content;
  return (
    <section className="relative flex min-h-[clamp(600px,60cqi,780px)] flex-col text-white">
      <TopMedia
        mode={mode}
        images={top.imageUrls}
        video={top.videoUrl}
        className="!absolute inset-0"
        // Until the photo arrives, and for a restaurant with no photo yet,
        // the theme's own dark gradient makes a finished top.
        style={{ background: "var(--sf-hero-grad)" }}
        controlsClassName="right-[clamp(20px,4.4cqi,56px)] bottom-[clamp(32px,5cqi,64px)]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "var(--sf-scrim),linear-gradient(180deg,#00000066 0%,#00000000 26%,#000000A6 100%)",
          }}
        />
      </TopMedia>
      <Header site={site} overPhoto />
      <div className="sf-wrap sf-on-photo relative mt-auto pt-6 pb-[clamp(32px,5cqi,64px)]">
        <h1 className="sf-h m-0 max-w-[max(56cqi,330px)]">
          {top.heading ?? site.name}
        </h1>
        {top.text && (
          <p className="mt-3 mb-0 max-w-[30em] text-[clamp(17px,1.8cqi,22px)]">
            {top.text}
          </p>
        )}
        <div className="mt-[26px] flex flex-wrap items-center gap-x-3.5 gap-y-3">
          <OrderButtons site={site} second="p" />
        </div>
        <div className="mt-[22px]">
          <OpenLine site={site} />
        </div>
      </div>
    </section>
  );
}

/** The headline on the left, a large photo on the right. */
function SplitTop({ site, Header, mode }: TopProps & { mode: Mode }) {
  const { top } = site.config.content;
  const hasMedia = top.imageUrls.length > 0 || top.videoUrl !== undefined;
  return (
    <>
      <Header site={site} />
      <section className="sf-wrap flex flex-wrap items-center gap-x-14 gap-y-9 pt-[clamp(12px,2.6cqi,36px)] pb-[clamp(48px,7cqi,88px)]">
        <div className="min-w-0 flex-[1_1_380px]">
          <h1 className="sf-h m-0">{top.heading ?? site.name}</h1>
          {top.text && (
            <p className="mt-[22px] mb-0 max-w-[30em] text-[19px] text-quiet">
              {top.text}
            </p>
          )}
          <div className="mt-7 flex flex-wrap gap-3">
            <OrderButtons site={site} second="o" />
          </div>
          <div className="mt-6">
            <OpenLine site={site} />
          </div>
        </div>
        {hasMedia && (
          <div className="relative min-w-0 flex-[1_1_380px]">
            <TopMedia
              mode={mode}
              images={top.imageUrls}
              video={top.videoUrl}
              sizes={halfPage}
              className="w-full rounded-hero"
              controlsClassName={
                site.theme.radius.hero === "50%" ? insideRound : undefined
              }
              style={{
                aspectRatio: site.theme.layout.heroAspect,
                background: "var(--sf-hero-grad)",
              }}
            />
          </div>
        )}
      </section>
    </>
  );
}

/** The restaurant's name as a giant outlined word behind one round photo. */
function TypeTop({ site, Header, mode }: TopProps & { mode: Mode }) {
  const { top } = site.config.content;
  const hasMedia = top.imageUrls.length > 0 || top.videoUrl !== undefined;
  return (
    <>
      <Header site={site} />
      {/* The word is wider than the page on purpose. It must not widen it. In
          some fonts it is also taller than its line, over the header's links,
          so it takes no clicks. */}
      <section className="relative overflow-x-clip [contain:inline-size] px-[clamp(20px,4.4cqi,56px)] pt-[clamp(4px,1.6cqi,20px)] pb-[clamp(40px,6cqi,72px)] text-center">
        {/* Its letters are taller than its line, so its box reaches up over the
            header. A tap there is for the header, not for the word. */}
        <p
          aria-hidden="true"
          className="sf-h pointer-events-none mx-[-30cqi] my-0 whitespace-nowrap text-[clamp(84px,24cqi,320px)] text-transparent leading-[.82]"
          style={{ WebkitTextStroke: "2px var(--sf-line)" }}
        >
          {site.name}
        </p>
        {hasMedia && (
          <div className="relative mx-auto mt-[clamp(-170px,-12.5cqi,-44px)] w-[min(480px,76cqi)]">
            <TopMedia
              mode={mode}
              images={top.imageUrls}
              video={top.videoUrl}
              sizes="480px"
              className="aspect-square w-full rounded-full"
              controlsClassName={insideRound}
            />
          </div>
        )}
        <h1 className="sf-h mx-auto mt-5 mb-0 max-w-[13em]">
          {top.heading ?? site.name}
        </h1>
        {top.text && (
          <p className="mx-auto mt-4 mb-0 max-w-[34em] text-[18px] text-quiet">
            {top.text}
          </p>
        )}
        <div className="mt-[26px] flex flex-wrap justify-center gap-3">
          <OrderButtons site={site} second="o" />
        </div>
        <div className="mt-5">
          <OpenLine site={site} />
        </div>
      </section>
    </>
  );
}

/** The headline in the middle, above a row of three framed photos. */
function FramedTop({ site, Header, mode }: TopProps & { mode: Mode }) {
  const { top } = site.config.content;
  const [first, left, right, ...more] = top.imageUrls;
  // The middle frame is the one that moves. The side frames stay still.
  const middle = first ? [first, ...more] : [];
  const frames = [left, "middle", right].filter(
    (frame) =>
      frame !== undefined && (frame !== "middle" || first || top.videoUrl),
  );
  return (
    <>
      <Header site={site} />
      <section className="sf-wrap sf-art-hero relative pt-[clamp(20px,4cqi,56px)] pb-[clamp(48px,7cqi,88px)] text-center">
        <h1 className="sf-h mx-auto my-0 max-w-[12em]">
          {top.heading ?? site.name}
        </h1>
        {top.text && (
          <p className="mx-auto mt-5 mb-0 max-w-[32em] text-[19px] text-quiet">
            {top.text}
          </p>
        )}
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <OrderButtons site={site} second="o" />
        </div>
        {/* The info strip header already says whether the kitchen is open. */}
        {site.config.look.header !== "INFO_STRIP" && (
          <div className="mt-5">
            <OpenLine site={site} />
          </div>
        )}
        {frames.length > 0 && (
          <div
            className="mx-auto mt-[clamp(32px,5cqi,56px)] grid items-end gap-[clamp(8px,2cqi,24px)]"
            style={{
              gridTemplateColumns: `repeat(${frames.length},minmax(0,1fr))`,
              // One or two photos keep a frame's size, not the page's width.
              maxWidth:
                frames.length < 3 ? `${frames.length * 420}px` : undefined,
            }}
          >
            {frames.map((frame) =>
              frame === "middle" ? (
                <TopMedia
                  key="middle"
                  mode={mode}
                  images={middle}
                  video={top.videoUrl}
                  sizes={frameSizes}
                  className="aspect-[4/5] w-full rounded-hero"
                  // On a phone the frame is narrower than the three buttons
                  // are, and the first one would be cut away.
                  controlsClassName="right-3.5 bottom-3.5 @max-[560px]:right-1 @max-[560px]:bottom-1 @max-[560px]:gap-0.5 @max-[560px]:p-0.5 @max-[560px]:[&>button]:size-[clamp(24px,7cqi,40px)]"
                  style={{ background: "var(--sf-acc)" }}
                />
              ) : (
                <TopMedia
                  key={frame}
                  mode="STILL_PHOTO"
                  images={[frame as string]}
                  sizes={frameSizes}
                  className="aspect-square w-full rounded-hero"
                />
              ),
            )}
          </div>
        )}
      </section>
    </>
  );
}

/**
 * The theme decides how the top is laid out. The operator's choice decides
 * what its picture does: stay still, change, or play as a silent video.
 */
function Top(props: TopProps & { mode: Mode }) {
  const { theme, config } = props.site;
  const layout = theme.layout.hero;
  const { top } = config.content;
  // The header that lies over the photo needs a photo under it. In a theme
  // that sets its photo beside or below the headline, the photo fills the
  // top instead. With no photo, the theme's own top and a plain header stay.
  const overPhoto =
    config.look.header === "OVER_PHOTO" &&
    (top.imageUrls.length > 0 || top.videoUrl !== undefined);
  if (layout === "bleed" || overPhoto) return <BleedTop {...props} />;
  if (layout === "framed") return <FramedTop {...props} />;
  if (layout === "type") return <TypeTop {...props} />;
  return <SplitTop {...props} />;
}

export function StillPhotoTop(props: TopProps) {
  return <Top {...props} mode="STILL_PHOTO" />;
}
export function ChangingPhotosTop(props: TopProps) {
  return <Top {...props} mode="CHANGING_PHOTOS" />;
}
export function SilentVideoTop(props: TopProps) {
  return <Top {...props} mode="SILENT_VIDEO" />;
}
