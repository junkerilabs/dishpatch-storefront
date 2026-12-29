import { DialogClose } from "@/components/ui/dialog";

/**
 * The theme's own heading in a sheet. The shared dialog title sets a weight
 * and a line height of its own, so both are named again here.
 */
export const sheetTitle =
  "sf-h m-0 font-[weight:var(--sf-display-weight)] leading-(--sf-display-leading)";

/**
 * The boards' close button: a round button in the card's colour, so it can be
 * read on a photo too. `plain` is the one in a pop-up's own heading row.
 */
export function SheetClose({ plain = false }: { plain?: boolean }) {
  return (
    <DialogClose
      aria-label="Close"
      className={`absolute top-3.5 right-3.5 grid size-11 cursor-pointer place-items-center rounded-full bg-card text-[22px] text-ink leading-none ${plain ? "border border-line" : "border-0 shadow-[0_4px_12px_#00000033]"}`}
    >
      <span aria-hidden>×</span>
    </DialogClose>
  );
}
