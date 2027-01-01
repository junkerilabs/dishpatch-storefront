import { refreshEveryMs } from "./use-open-orders";

/**
 * Beside the count of open orders: whether changes show as they happen.
 * Nothing while the connection is lost, which has a notice of its own.
 */
export function LiveState({ live, lost }: { live: boolean; lost: boolean }) {
  if (lost) return null;
  return (
    <span className="whitespace-nowrap">
      {" · "}
      {live ? (
        <span
          aria-hidden="true"
          className="bg-ok mr-1.5 inline-block size-2 rounded-full align-middle"
        />
      ) : null}
      <span>
        {live ? "Live" : `Updates every ${refreshEveryMs / 1000} seconds`}
      </span>
    </span>
  );
}
