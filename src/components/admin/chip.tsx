import { cn } from "cn";
import type { ReactNode } from "react";

const tones = {
  plain: "text-ink2",
  ok: "min-h-6 rounded px-2 bg-okbg text-oktx",
  warn: "min-h-6 rounded px-2 bg-warnbg text-warntx",
  info: "min-h-6 rounded px-2 bg-infobg text-infotx",
  bad: "min-h-6 rounded px-2 bg-badbg text-badtx",
  ink: "min-h-6 rounded px-2 bg-ink text-paper",
  acc: "min-h-6 rounded px-2 bg-acc text-ink",
} as const;

export type ChipTone = keyof typeof tones;

/** A status word, from dp-core.mjs ".chip". The text carries the meaning, not the colour. */
export function Chip({
  tone = "plain",
  children,
  className,
}: {
  tone?: ChipTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-[5px] text-[13px] leading-[1.2] font-semibold whitespace-nowrap",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
