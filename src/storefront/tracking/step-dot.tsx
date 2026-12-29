import { Icon } from "@/storefront/sections/icons";
import type { Step } from "./track-rules";

/** One step's mark: done, now, still to come, or the cancellation. */
export function StepDot({ step }: { step: Step }) {
  if (step.key === "cancelled")
    return (
      <span className="grid size-[30px] place-items-center rounded-full bg-ink font-bold text-[20px] text-page leading-none">
        ×
      </span>
    );
  if (step.state === "done")
    return (
      <span className="grid size-[30px] place-items-center rounded-full bg-brand text-on-brand">
        <Icon name="check" size={16} />
      </span>
    );
  if (step.state === "now")
    return (
      <span className="grid size-[30px] place-items-center rounded-full border-[3px] border-brand bg-card">
        <span className="size-2.5 rounded-full bg-brand" />
      </span>
    );
  return (
    <span className="block size-[30px] rounded-full border-2 border-line bg-card" />
  );
}
