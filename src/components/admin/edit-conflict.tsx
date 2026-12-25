import { EDIT_CONFLICT_TEXT, EDIT_CONFLICT_TITLE } from "@/admin/problems";
import { Button } from "./button";
import { Notice } from "./notice";

/**
 * Shown when a save answers 412: the record changed after it was opened.
 * The form keeps what the person typed. Loading the newer version gives
 * the next save the right version; what they typed is still in the form.
 */
export function EditConflict({
  onLoadNewer,
  loading = false,
}: {
  onLoadNewer: () => void;
  loading?: boolean;
}) {
  return (
    <Notice tone="warn" title={EDIT_CONFLICT_TITLE}>
      <p>{EDIT_CONFLICT_TEXT} What you typed is still here.</p>
      <Button small className="mt-2" onClick={onLoadNewer} disabled={loading}>
        {loading ? "Loading…" : "Load the newer version"}
      </Button>
    </Notice>
  );
}
