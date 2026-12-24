import { useRef } from "react";

/**
 * The `Idempotency-Key` for orders, payments and refunds. Sending the same
 * body again reuses the key, so a retry cannot create a second order. A
 * changed body, or anything sent after `done()`, gets a new key.
 */
export function useIdempotencyKey() {
  const attempt = useRef<{ body: string; key: string }>(undefined);
  return {
    keyFor(data: unknown) {
      const body = JSON.stringify(data);
      if (attempt.current?.body !== body)
        attempt.current = { body, key: crypto.randomUUID() };
      return attempt.current.key;
    },
    /** Call when the request succeeded. */
    done() {
      attempt.current = undefined;
    },
  };
}
