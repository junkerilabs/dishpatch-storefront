/**
 * A text box, a phone number or a list, as every guest form draws it. What is
 * typed is in regular weight, though the label around it is bold.
 */
export const input =
  "min-h-[50px] w-full rounded-button border border-line bg-page px-3.5 font-normal text-[16px] text-ink aria-[invalid=true]:border-destructive";
/** The same for a longer text: it takes half the panel's corner. */
export const area =
  "w-full resize-y rounded-[calc(var(--sf-r)*0.5)] border border-line bg-page px-3.5 py-3 font-normal text-[16px] text-ink aria-[invalid=true]:border-destructive";
