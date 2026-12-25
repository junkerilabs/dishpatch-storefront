import { problemText } from "@/admin/problems";
import { ApiProblem } from "@/api/http";
import { Button } from "./button";
import { Notice } from "./notice";

/**
 * A refusal or a failure, in plain words, with the request ID so
 * support can find it.
 */
export function ProblemNotice({
  error,
  title,
  onRetry,
  className,
}: {
  error: unknown;
  title?: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <Notice
      title={title}
      requestId={error instanceof ApiProblem ? error.requestId : undefined}
      className={className}
    >
      <p>{problemText(error)}</p>
      {onRetry ? (
        <Button small className="mt-2" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </Notice>
  );
}
