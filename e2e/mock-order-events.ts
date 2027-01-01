// The live order streams of the stand-in backend, as its
// OrderStreamController sends them: a location's changes as server-sent
// events, "ready" once a stream is open, and what was missed for a client
// that names the last event it got.
import type { ServerResponse } from "node:http";

type Order = { id: string; locationId?: string; status: string };
type Change = {
  orderId: string;
  locationId?: string;
  change: string;
  status: string;
  changedAt: string;
};

let changes: Change[] = [];
let blocked = false;
const open = new Map<ServerResponse, string>();
/** The `Last-Event-ID` of every stream asked for, "" for none. */
let asked: string[] = [];

const write = (to: ServerResponse, name: string, data: object, id: string) =>
  to.write(`event: ${name}\nid: ${id}\ndata: ${JSON.stringify(data)}\n\n`);

/** Ends every stream, as an access token running out or a restart does. */
export function endOrderEvents() {
  for (const response of open.keys()) response.end();
  open.clear();
}

export function resetOrderEvents() {
  endOrderEvents();
  changes = [];
  asked = [];
  blocked = false;
}

export function tellOrderChange(order: Order, change: string) {
  const told = {
    orderId: order.id,
    locationId: order.locationId,
    change,
    status: order.status,
    changedAt: new Date().toISOString(),
  };
  changes.push(told);
  for (const [response, locationId] of open)
    if (locationId === order.locationId)
      write(response, "order-changed", told, told.changedAt);
}

/** Opens a stream. False while a test has them refused. */
export function openOrderEvents(
  locationId: string,
  lastEventId: string | undefined,
  response: ServerResponse,
) {
  asked.push(lastEventId ?? "");
  if (blocked) return false;
  response.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-store, max-age=0, must-revalidate",
    "X-Accel-Buffering": "no",
  });
  for (const missed of lastEventId ? changes : [])
    if (
      missed.locationId === locationId &&
      missed.changedAt > (lastEventId ?? "")
    )
      write(
        response,
        "order-changed",
        { ...missed, change: "MISSED" },
        missed.changedAt,
      );
  write(response, "ready", {}, new Date().toISOString());
  open.set(response, locationId);
  response.on("close", () => open.delete(response));
  return true;
}

/** Not in the contract: a test cuts the streams, or has them refused. */
export function orderEventsTest(how: "cut" | "blocked" | "allowed") {
  blocked = how === "blocked";
  if (how !== "allowed") endOrderEvents();
}
export const orderEventsSeen = () => ({ open: open.size, asked });
