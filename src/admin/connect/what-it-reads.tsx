import { CheckIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";

// What a chat agent gets to see, in plain words. The backend decides it: these
// follow the tools of its chat server (KAN-396 to KAN-398), and the last line
// follows the ones that only an owner's chat agent may use.
const reads = [
  "Sales, orders and what is booked ahead",
  "The menu, prices and what is sold out",
  "Table bookings, reviews and rewards",
  "Guests’ names, and what they ordered and spent",
  "Refunds and card disputes",
  "Opening hours, printers and whether ordering is paused",
];
const ownerReads = "Payouts, promo codes and the activity log";
const cannot = [
  "Change, add or delete anything",
  "See guests’ email addresses, phone numbers or street addresses",
  "See card details of any kind",
];

function List({
  heading: Heading,
  title,
  icon,
  lines,
}: {
  heading: "h2" | "h3";
  title: string;
  icon: ReactNode;
  lines: readonly string[];
}) {
  return (
    <div>
      <Heading className="text-sm font-extrabold">{title}</Heading>
      <ul className="mt-1 list-none p-0">
        {lines.map((line) => (
          <li key={line} className="flex items-start gap-2.5 py-[5px]">
            {icon}
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The two lists from the board "Settings: chat agent, on", side by side where they fit. */
export function WhatItReads({
  owner,
  heading,
}: {
  owner: boolean;
  /** The level below the title these lists stand under. */
  heading: "h2" | "h3";
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-x-6 gap-y-3 text-[15px]">
      <List
        heading={heading}
        title="It can read"
        lines={owner ? [...reads, ownerReads] : reads}
        icon={
          <CheckIcon
            aria-hidden="true"
            className="text-ok mt-0.5 size-[18px] flex-none"
          />
        }
      />
      <List
        heading={heading}
        title="It cannot"
        lines={cannot}
        icon={
          <XIcon
            aria-hidden="true"
            className="text-badtx mt-0.5 size-[18px] flex-none"
          />
        }
      />
    </div>
  );
}
