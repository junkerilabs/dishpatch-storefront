"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ComponentType, type ReactNode, useEffect, useState } from "react";
import { listAnnouncements } from "@/api/generated/endpoints/public-announcement-controller/public-announcement-controller";
import type { AnnouncementResponse } from "@/api/generated/model";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Photo } from "@/storefront/photo";
import { SheetClose, sheetTitle } from "@/storefront/sheet-close";
import {
  dayIn,
  nothingSeen,
  pageKind,
  readSeen,
  type Seen,
  sitePath,
  toShow,
  withClosed,
} from "./announce-rules";

function PromoCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="rounded-button border-2 border-brand border-dashed px-4 py-2 font-bold text-[18px] tracking-[0.12em]">
        <span className="sr-only">Promo code </span>
        {code}
      </span>
      <button
        type="button"
        className="min-h-[44px] cursor-pointer border-0 bg-transparent p-0 font-bold text-ink underline"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
          } catch {
            // No clipboard here: the code is on the page to type.
            setCopied(false);
          }
        }}
      >
        Copy code
      </button>
      <span role="status" className="font-semibold text-[14px]">
        {copied ? "Copied." : ""}
      </span>
    </div>
  );
}

type Words = ComponentType<{ className?: string; children?: ReactNode }>;

/** The popup's sizes and surface, shared with the admin's preview. */
export const popupClass =
  "flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-(--sf-r) bg-card p-0 text-[17px] text-ink sm:max-w-[460px]";

/**
 * What a pop-up holds. The heading and the words are the dialog's own parts
 * on the site; the admin's preview, which is no dialog, passes plain ones.
 */
export function PopupBody({
  announcement,
  onClose,
  Title,
  Words,
}: {
  announcement: AnnouncementResponse;
  onClose: () => void;
  Title: Words;
  Words: Words;
}) {
  const { button } = announcement;
  const href = sitePath(button?.path);
  const offer = announcement.type === "OFFER";
  return (
    <div className="grid auto-rows-max gap-4 overflow-y-auto p-[26px]">
      {announcement.imageUrl && (
        <div className="sf-slot -mx-[26px] -mt-[26px] aspect-[16/9]">
          <Photo
            sizes="(min-width: 640px) 460px, 100vw"
            src={announcement.imageUrl}
            alt=""
            className="absolute inset-0 size-full object-cover"
          />
        </div>
      )}
      <div className="flex items-start gap-3.5">
        {!offer && (
          <span
            aria-hidden
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-band text-brand"
          >
            <Bell className="size-5" />
          </span>
        )}
        <div className="grid min-w-0 gap-2">
          <Title className={`${sheetTitle} pr-10 text-[28px]`}>
            {announcement.title}
          </Title>
          {announcement.body ? (
            <Words className="m-0 text-[17px] text-quiet">
              {announcement.body}
            </Words>
          ) : (
            <Words className="sr-only">
              {offer ? "An offer" : "A notice"} from the restaurant.
            </Words>
          )}
        </div>
      </div>
      {announcement.promoCode && <PromoCode code={announcement.promoCode} />}
      <div
        className={
          offer
            ? "grid gap-2 pt-1"
            : "grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-3 pt-1"
        }
      >
        {href && button?.label && (
          <Link
            href={href}
            onClick={onClose}
            className="sf-btn justify-center bg-brand text-on-brand no-underline"
          >
            {button.label}
          </Link>
        )}
        <button
          type="button"
          className={
            offer && href && button?.label
              ? "min-h-[44px] cursor-pointer justify-self-center border-0 bg-transparent p-0 font-bold text-ink underline"
              : href && button?.label
                ? "sf-btn sf-btn-o cursor-pointer justify-center"
                : "sf-btn cursor-pointer justify-center border-0 bg-brand text-on-brand"
          }
          onClick={onClose}
        >
          {offer ? "No thanks" : "Got it"}
        </button>
      </div>
    </div>
  );
}

function Popup({
  announcement,
  onClose,
}: {
  announcement: AnnouncementResponse;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        data-announcement={announcement.type}
        className={popupClass}
      >
        <PopupBody
          announcement={announcement}
          onClose={onClose}
          Title={DialogTitle}
          Words={DialogDescription}
        />
        <SheetClose />
      </DialogContent>
    </Dialog>
  );
}

export function Bar({
  announcement,
  onClose,
}: {
  announcement: AnnouncementResponse;
  onClose: () => void;
}) {
  const { button } = announcement;
  const href = sitePath(button?.path);
  return (
    <aside
      aria-label="Announcement"
      data-announcement="BAR"
      className="flex items-center justify-center gap-x-4 gap-y-1 bg-ink px-4 py-2 text-[15px] text-page"
    >
      <p className="m-0 min-w-0 text-center [overflow-wrap:anywhere]">
        <span className="font-bold">{announcement.title}</span>
        {announcement.body && <span> {announcement.body}</span>}
        {href && button?.label && (
          <>
            {" "}
            <Link
              href={href}
              className="inline-flex min-h-[32px] items-center font-bold text-page underline"
            >
              {button.label}
            </Link>
          </>
        )}
      </p>
      <button
        type="button"
        aria-label="Close announcement"
        className="flex size-11 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent text-[22px] text-page leading-none"
        onClick={onClose}
      >
        <span aria-hidden>×</span>
      </button>
    </aside>
  );
}

/**
 * The restaurant's announcements for this page: the bar above the header,
 * and one pop-up at a time. Which show, and how often, is the owner's choice;
 * the count is kept on the guest's device.
 */
export function Announcements({
  locationId,
  timeZone,
}: {
  locationId: string | undefined;
  timeZone?: string;
}) {
  const page = pageKind(usePathname());
  const [all, setAll] = useState<AnnouncementResponse[]>([]);
  // Read from the device after the page is drawn, so the server's page and
  // the browser's first one are the same.
  const [seen, setSeen] = useState<Seen>();
  const [closedHere, setClosedHere] = useState<string[]>([]);

  useEffect(() => {
    if (!locationId || page === "paying") return;
    let current = true;
    setSeen(readSeen());
    listAnnouncements(locationId).then(
      ({ data }) => current && setAll(Array.isArray(data) ? data : []),
      // An announcement that cannot be read is not worth an error.
      () => {},
    );
    return () => {
      current = false;
    };
  }, [locationId, page]);

  if (!seen) return null;
  const today = dayIn(timeZone);
  const { popups, bar } = toShow(
    all.filter((one) => !closedHere.includes(one.id ?? "")),
    page,
    seen,
    today,
  );
  const close = (announcement: AnnouncementResponse) => {
    const id = announcement.id ?? "";
    setClosedHere((before) => [...before, id]);
    setSeen((before) => withClosed(before ?? nothingSeen, id, today));
  };
  const popup = popups[0];
  return (
    <>
      {bar && <Bar announcement={bar} onClose={() => close(bar)} />}
      {popup && (
        <Popup
          key={popup.id}
          announcement={popup}
          onClose={() => close(popup)}
        />
      )}
    </>
  );
}
