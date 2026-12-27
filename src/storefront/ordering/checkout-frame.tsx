import type { ReactNode } from "react";

export const coCard =
  // Nothing inside a card may make it wider than the screen.
  "grid min-w-0 gap-4 rounded-panel border border-line bg-card p-[clamp(18px,2.2cqi,28px)] *:min-w-0";
export const coInput =
  "min-h-[50px] w-full rounded-button border border-line bg-page px-3.5 text-[16px] text-ink aria-[invalid=true]:border-destructive";
export const coArea =
  "w-full resize-y rounded-[calc(var(--sf-r)*0.5)] border border-line bg-page px-3.5 py-3 font-normal text-[16px] text-ink";
export const coLabel = "grid content-start gap-1.5 font-bold text-[14px]";
export const coError = "m-0 font-semibold text-[14px] text-destructive";
export const coLink =
  "cursor-pointer border-0 bg-transparent p-0 font-bold text-[14px] text-ink underline underline-offset-2";
/** A tinted strip inside a card: a prompt, an applied code, a notice. */
export const coStrip =
  "rounded-[calc(var(--sf-r)*0.5)] bg-band px-3.5 py-2.5 text-[14px]";
/** A choice drawn as a card: a way to pay, a saved address. */
export const coChoice =
  "flex cursor-pointer items-start gap-3.5 rounded-[calc(var(--sf-r)*0.5)] border border-line px-4 py-3.5 has-checked:border-brand has-checked:shadow-[inset_0_0_0_1px_var(--sf-pri)]";
/** The same card, holding more than its label: the card fields open in it. */
export const coChoiceBox =
  "rounded-[calc(var(--sf-r)*0.5)] border border-line px-4 py-3.5 has-checked:border-brand has-checked:shadow-[inset_0_0_0_1px_var(--sf-pri)]";
export const coRadio = "mt-0.5 size-5 shrink-0 accent-(--sf-pri)";

/** One numbered step of checkout, as a card. */
export function Step({
  number,
  title,
  id,
  children,
}: {
  number: number;
  title: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={coCard}>
      <h2 id={id} className="m-0 flex items-center gap-3 font-bold text-[19px]">
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-full bg-ink font-bold text-[13px] text-page"
        >
          {number}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A row with a round icon, two lines of words and a link to change it. */
export function Fact({
  icon,
  title,
  detail,
  action,
}: {
  icon: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3.5">
      <span
        aria-hidden="true"
        className="grid size-11 shrink-0 place-items-center rounded-full bg-band text-brand"
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="m-0 font-bold">{title}</p>
        {detail && <p className="m-0 text-[14px] text-quiet">{detail}</p>}
      </div>
      {action}
    </div>
  );
}
