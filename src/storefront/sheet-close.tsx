import { DialogClose } from "@/components/ui/dialog";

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
