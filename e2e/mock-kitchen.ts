// The kitchen's setup in the stand-in backend (KAN-385): a location's
// stations and late times, the tills and kitchen screens paired to it, and
// whether the tills show who is calling.
// It follows the backend's KitchenSetupController and DeviceController:
// whoever works there reads the setup, managers and owners change it and see
// the devices.
import type { Call } from "./mock-settings";

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${`${n}`.padStart(12, "0")}`;
const ago = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

type Station = {
  id?: string;
  name: string;
  color: string;
  categoryIds: string[];
  itemIds: string[];
};
const firstSetup = () => ({
  version: 0,
  lateYellowMinutes: 10,
  lateRedMinutes: 20,
  stations: [] as Station[],
  commentColor: undefined as string | undefined,
  commentWords: [] as { word: string; color: string }[],
});
const firstDevices = () => [
  {
    id: uuid(821),
    name: "Front counter",
    kind: "TILL",
    pairedAt: ago(17 * 24 * 60),
    pairedByName: "Tenzin L.",
    lastSeenAt: ago(0),
  },
  {
    id: uuid(822),
    name: "Steamer",
    kind: "KITCHEN",
    pairedAt: ago(9 * 24 * 60),
    pairedByName: "Pemba Sherpa",
    lastSeenAt: ago(24 * 60),
  },
];
let setups = new Map<string, ReturnType<typeof firstSetup>>();
let devices = firstDevices();
let added = 0;
const callerId = new Set<string>();

/** Each browser test starts with no stations and the same two devices. */
export function resetKitchen() {
  setups = new Map();
  devices = firstDevices();
  added = 0;
  callerId.clear();
}

/** Answers a call about the kitchen. False when the call is not one of these. */
export function kitchenRoutes(call: Call): boolean {
  const { route, role, send } = call;
  const refuse = (status: number, code: string) => {
    call.refuse(status, code);
    return true;
  };
  const setup = /^(GET|PUT) \/locations\/([^/]+)\/kitchen-setup$/.exec(route);
  if (setup) {
    const [, method, locationId] = setup;
    const saved = setups.get(locationId) ?? firstSetup();
    if (method === "PUT") {
      if (role === "STAFF") return refuse(403, "FORBIDDEN");
      if (call.header("if-match") !== `"${saved.version}"`)
        return refuse(412, "PRECONDITION_FAILED");
      const sent = JSON.parse(call.body) as typeof saved;
      // Without its words, the comments keep their colors.
      if (sent.commentWords) saved.commentColor = undefined;
      Object.assign(saved, sent, {
        version: saved.version + 1,
        stations: sent.stations.map((station) => {
          added += 1;
          return { ...station, id: station.id ?? uuid(800 + added) };
        }),
      });
      setups.set(locationId, saved);
    }
    const { version, ...body } = saved;
    send(200, body, { ETag: `"${version}"` });
    return true;
  }
  if (/^POST \/admin\/locations\/[^/]+\/device-pairing-codes$/.test(route)) {
    if (role === "STAFF") return refuse(403, "FORBIDDEN");
    send(201, { code: "K7QPM-4MXDT", expiresAt: ago(-15) });
    return true;
  }
  if (/^GET \/admin\/locations\/[^/]+\/device-limit$/.test(route)) {
    if (role === "STAFF") return refuse(403, "FORBIDDEN");
    send(200, { limit: 3, paired: devices.length });
    return true;
  }
  const callers = /^(GET|PUT) \/locations\/([^/]+)\/caller-id$/.exec(route);
  if (callers) {
    const [, method, locationId] = callers;
    if (method === "PUT") {
      if (role === "STAFF") return refuse(403, "FORBIDDEN");
      const { on } = JSON.parse(call.body) as { on: boolean };
      if (on) callerId.add(locationId);
      else callerId.delete(locationId);
    }
    send(200, { on: callerId.has(locationId) });
    return true;
  }
  const device =
    /^(GET|DELETE) \/admin\/locations\/([^/]+)\/devices(?:\/([^/]+))?$/.exec(
      route,
    );
  if (!device) return false;
  const [, method, , id] = device;
  if (role === "STAFF") return refuse(403, "FORBIDDEN");
  if (method === "GET")
    send(200, {
      content: devices,
      page: {
        size: 50,
        number: 0,
        totalElements: devices.length,
        totalPages: 1,
      },
    });
  else if (!devices.some((one) => one.id === id))
    return refuse(404, "NOT_FOUND");
  else {
    devices = devices.filter((one) => one.id !== id);
    send(204);
  }
  return true;
}
