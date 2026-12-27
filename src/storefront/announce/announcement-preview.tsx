"use client";

import { useEffect, useState } from "react";
import type { AnnouncementResponse } from "@/api/generated/model";
import { Bar, PopupBody, popupClass } from "./announcements";

export const ANNOUNCEMENT_PREVIEW = "announcement-preview";
export const ANNOUNCEMENT_PREVIEW_READY = "announcement-preview-ready";

const text = (value: unknown, most: number) =>
  typeof value === "string" ? value.slice(0, most) : "";

/** Only what an announcement shows, whatever was sent. */
export function readPreviewAnnouncement(
  sent: unknown,
): AnnouncementResponse | undefined {
  if (!sent || typeof sent !== "object") return undefined;
  const one = sent as Record<string, unknown>;
  const type = text(one.type, 10);
  if (type !== "OFFER" && type !== "ALERT" && type !== "BAR") return undefined;
  const image = text(one.imageUrl, 2100);
  const button =
    one.button && typeof one.button === "object"
      ? (one.button as Record<string, unknown>)
      : undefined;
  const label = text(button?.label, 40);
  const path = text(button?.path, 500);
  return {
    id: "preview",
    type,
    title: text(one.title, 100),
    body: text(one.body, 1000),
    imageUrl: /^(https:\/\/|blob:)/.test(image) ? image : undefined,
    promoCode:
      type === "OFFER" ? text(one.promoCode, 50) || undefined : undefined,
    button: label && path ? { label, path } : undefined,
  };
}

const Heading = (props: { className?: string; children?: React.ReactNode }) => (
  <h2 {...props} />
);
const Words = (props: { className?: string; children?: React.ReactNode }) => (
  <p {...props} />
);

/**
 * One announcement in the site's own theme, for the admin's editor to show
 * in a frame. The editor, on the same site, sends it as it is typed. Nothing
 * in it goes anywhere: it is a picture of the bar or the pop-up.
 */
export function AnnouncementPreview() {
  const [shown, setShown] = useState<AnnouncementResponse>();
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === ANNOUNCEMENT_PREVIEW)
        setShown(readPreviewAnnouncement(event.data.announcement));
    };
    window.addEventListener("message", receive);
    window.parent.postMessage(
      { type: ANNOUNCEMENT_PREVIEW_READY },
      window.location.origin,
    );
    return () => window.removeEventListener("message", receive);
  }, []);

  if (!shown) return null;
  const announcement = {
    ...shown,
    title: shown.title || "Your title",
  };
  return (
    // inert: the preview's buttons and links do nothing.
    <div inert className="min-h-dvh bg-page">
      {announcement.type === "BAR" ? (
        <Bar announcement={announcement} onClose={() => {}} />
      ) : (
        <div className="grid min-h-dvh place-items-center bg-black/40 p-4">
          <div data-announcement={announcement.type} className={popupClass}>
            <PopupBody
              announcement={announcement}
              onClose={() => {}}
              Title={Heading}
              Words={Words}
            />
          </div>
        </div>
      )}
    </div>
  );
}
