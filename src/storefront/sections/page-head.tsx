import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";

/** The frame of a page with a heading of its own: contact, reservations. */
export const pageWrap =
  "sf-wrap pt-[clamp(28px,4cqi,56px)] pb-[clamp(40px,6cqi,80px)]";
/** The form beside its column of facts. */
export const pageColumns =
  "mt-[clamp(24px,3.6cqi,44px)] flex flex-wrap items-start gap-[clamp(20px,3.6cqi,48px)]";
/** The card a page's form sits in. */
export const pageCard =
  "min-w-0 rounded-panel border border-line bg-card p-[clamp(18px,2.6cqi,32px)]";

/** A small line in the main colour, the page's heading, and a sentence. */
export function PageHead({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <>
      <p className="sf-eb text-brand">{eyebrow}</p>
      <h1 className="sf-h mt-3 mb-0 text-(length:--sf-h2)">{title}</h1>
      <p className="mt-3.5 mb-0 max-w-[34em] text-[19px] text-quiet">
        {children}
      </p>
    </>
  );
}

/** A fact beside a form: a round icon, a bold line, and quiet words. */
export function Info({
  icon,
  title,
  children,
}: {
  icon: IconName;
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-3.5">
      <span
        aria-hidden="true"
        className="grid size-11 flex-none place-items-center rounded-full bg-band text-brand"
      >
        <Icon name={icon} size={20} />
      </span>
      <div className="min-w-0">
        <b className="block">{title}</b>
        <div className="text-quiet">{children}</div>
      </div>
    </div>
  );
}
