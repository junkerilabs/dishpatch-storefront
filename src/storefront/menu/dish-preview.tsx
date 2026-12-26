"use client";

import { useEffect, useState } from "react";

/** A dish as the admin's item editor describes it, not yet saved. */
export type PreviewDish = {
  name: string;
  description: string;
  /** Ready to show, such as "$12.50". */
  price: string;
  imageUrl?: string;
  tags: string[];
};
export const DISH_PREVIEW = "dish-preview";
export const DISH_PREVIEW_READY = "dish-preview-ready";

const text = (value: unknown, most: number) =>
  typeof value === "string" ? value.slice(0, most) : "";

/** Only what a dish card shows, whatever was sent. */
export function readPreviewDish(sent: unknown): PreviewDish | undefined {
  if (!sent || typeof sent !== "object") return undefined;
  const dish = sent as Record<string, unknown>;
  const image = text(dish.imageUrl, 2100);
  return {
    name: text(dish.name, 150),
    description: text(dish.description, 1000),
    price: text(dish.price, 20),
    imageUrl: /^(https:\/\/|blob:)/.test(image) ? image : undefined,
    tags: (Array.isArray(dish.tags) ? dish.tags : [])
      .slice(0, 20)
      .map((tag) => text(tag, 50))
      .filter(Boolean),
  };
}

/**
 * One dish card in the site's own theme, for the admin's item editor to show
 * in a frame. The editor, on the same site, sends the dish as it is typed.
 */
export function DishPreview() {
  const [dish, setDish] = useState<PreviewDish>();
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === DISH_PREVIEW)
        setDish(readPreviewDish(event.data.dish));
    };
    window.addEventListener("message", receive);
    window.parent.postMessage(
      { type: DISH_PREVIEW_READY },
      window.location.origin,
    );
    return () => window.removeEventListener("message", receive);
  }, []);

  if (!dish) return null;
  return (
    <ul className="m-0 list-none bg-page p-3">
      <li className="flex min-h-[136px] gap-3.5 rounded-panel border border-line bg-card p-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="m-0 font-bold text-[17px]">
            {dish.name || "Name of the dish"}
          </h3>
          <p className="m-0 flex-1 text-[15px] text-quiet">
            {dish.description}
          </p>
          {dish.tags.length > 0 && (
            <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
              {dish.tags.map((tag) => (
                <li
                  key={tag}
                  className="rounded-full bg-band px-2.5 py-0.5 font-semibold text-[13px]"
                >
                  {tag}
                </li>
              ))}
            </ul>
          )}
          {dish.price && <p className="m-0 font-bold">{dish.price}</p>}
        </div>
        {dish.imageUrl ? (
          <div className="relative flex-[0_0_108px] self-center">
            <div className="sf-slot aspect-square w-[108px] rounded-picture">
              {/* biome-ignore lint/performance/noImgElement: the photo's host is the backend's storage, which this app does not resize */}
              <img
                src={dish.imageUrl}
                alt=""
                decoding="async"
                className="absolute inset-0 size-full object-cover"
              />
            </div>
          </div>
        ) : null}
      </li>
    </ul>
  );
}
