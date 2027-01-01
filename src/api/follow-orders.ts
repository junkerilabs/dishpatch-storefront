import { streamLocationOrderEvents } from "./generated/endpoints/order-stream-controller/order-stream-controller";

/** The backend sends something every 20 seconds. After this long without a word the connection is dead. */
export const silentForMs = 50_000;

/**
 * Follows a location's orders as they change, until `leaving` is aborted.
 * The generated client reads the stream. It connects again when the stream
 * ends, which it does with the access token and every 15 minutes, names the
 * last event it got, and waits longer after each refusal. This adds a watch
 * for a connection that died without saying so.
 */
export async function followOrders(
  locationId: string,
  told: {
    /** Something changed, or may have while nobody listened: read again. */
    onNews: () => void;
    /** Whether changes arrive as they happen. */
    onLive: (live: boolean) => void;
  },
  leaving: AbortSignal,
) {
  while (!leaving.aborted) {
    const silence = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const heard = () => {
      clearTimeout(timer);
      timer = setTimeout(() => silence.abort(), silentForMs);
    };
    try {
      heard();
      const { stream } = await streamLocationOrderEvents(
        locationId,
        undefined,
        {
          signal: AbortSignal.any([leaving, silence.signal]),
          retryDelay: 500,
          retryInitial: true,
          // Not this person's location is an answer. Anything else, such as
          // too many streams, may be different in a while.
          shouldRetry: ({ status }) => status !== 403 && status !== 404,
          // A change between the last read and this moment was told to
          // nobody. It also covers the backend's "reload", which comes first
          // on a stream when it cannot say what was missed.
          onOpen: () => {
            told.onLive(true);
            told.onNews();
          },
          onRetry: () => {
            // Refused or cut off, and trying again. That is not silence.
            heard();
            told.onLive(false);
          },
        },
      );
      for await (const data of stream) {
        heard();
        // Only a change has anything in it. The rest say that all is well.
        if (data !== "{}") told.onNews();
      }
    } catch {
      // Refused for good, or this person left. The screen asks by itself.
    } finally {
      clearTimeout(timer);
      if (!leaving.aborted) told.onLive(false);
    }
    if (!silence.signal.aborted) return;
  }
}
