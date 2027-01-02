// The Printers part of the stand-in backend (DS-73): a location's printers,
// adding one by its CPU id, the code it prints, a test page, a new broker
// login and the print settings. It follows the backend's printing
// controllers: staff see printers and print test pages; managers and owners
// add, claim and remove them and change the settings.
import type { Call } from "./mock-settings";

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${`${n}`.padStart(12, "0")}`;

type Printer = {
  id: string;
  name: string;
  role: "KITCHEN" | "RECEIPT";
  cpuId: string;
  claimed: boolean;
  online: boolean;
  lastSeenAt?: string;
  connection?: string;
  problems: string[];
  /** The code on the slip it last printed. Never sent to the admin. */
  code?: string;
};

/** The codes a new printer prints, in order. */
const codes = ["48201937", "73016645", "20558814"];

const ago = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();
const seed = (): Map<string, Printer[]> =>
  new Map([
    [
      uuid(9),
      [
        {
          id: uuid(700),
          name: "Kitchen printer",
          role: "KITCHEN",
          cpuId: "60A44C3B0F12",
          claimed: true,
          online: true,
          lastSeenAt: ago(0),
          connection: "ETHERNET",
          problems: [],
        },
        {
          id: uuid(701),
          name: "Counter",
          role: "RECEIPT",
          cpuId: "60A44C3B0F77",
          claimed: true,
          online: false,
          lastSeenAt: ago(125),
          problems: [],
        },
      ],
    ],
  ]);
let printers = seed();
let added = 0;

const firstSettings = () => ({
  autoPrint: "ON_PLACED",
  charset: "WINDOWS_1252",
  codeTable: 16,
  customerCopies: 1,
  kitchenCopies: 1,
  receipt: {
    headerText: "",
    footerText: "",
    fullCustomerName: false,
    largeItems: false,
    hiddenSections: [] as string[],
  },
  version: 1,
});
let settings = new Map<string, ReturnType<typeof firstSettings>>();
let testPages: string[] = [];

/** Each browser test starts from the same printers. */
export function resetPrinters() {
  printers = seed();
  settings = new Map();
  testPages = [];
  added = 0;
}

/** Not in the contract: what Downtown's kitchen printer reports. */
export function setPrinterProblems(problems: string[]) {
  const kitchen = printers.get(uuid(9))?.[0];
  if (kitchen) kitchen.problems = problems;
}

const shown = ({ code: _code, ...printer }: Printer) => printer;

/**
 * Not in the contract: what a test does to a printer, and what it reads
 * back. True when the call was one of these.
 */
export function printerTestRoutes(
  route: string,
  body: string,
  send: (status: number, body?: object) => unknown,
): boolean {
  // Support gave the printer its first login and it connected, so it prints
  // the code that was waiting for it.
  if (route === "POST /test/printer-connects") {
    const { cpuId } = JSON.parse(body);
    for (const list of printers.values())
      for (const printer of list)
        if (printer.cpuId === cpuId) {
          printer.online = true;
          printer.lastSeenAt = ago(0);
          printer.connection = "WIFI";
        }
    send(204);
    return true;
  }
  // The test pages asked for since the last reset, by printer name.
  // Not in the contract: the first location's kitchen printer loses its power.
  if (route === "POST /test/printer-goes-offline") {
    const kitchen = printers.get(uuid(9))?.[0];
    if (kitchen) Object.assign(kitchen, { online: false, lastSeenAt: ago(40) });
    send(204);
    return true;
  }
  if (route === "GET /test/printer-test-pages") {
    send(200, { printers: testPages });
    return true;
  }
  return false;
}

/** Answers a printer call. False when the call is not one of these. */
export function printerRoutes(call: Call): boolean {
  const { route, role, send } = call;
  const refuse = (status: number, code: string, errors?: object[]) => {
    call.refuse(status, code, errors);
    return true;
  };
  const sent = () => (call.body ? JSON.parse(call.body) : {});

  const print = /^(GET|PUT) \/locations\/([^/]+)\/printer-settings$/.exec(
    route,
  );
  if (print) {
    const saved = settings.get(print[2]) ?? firstSettings();
    settings.set(print[2], saved);
    if (print[1] === "PUT") {
      if (role === "STAFF") return refuse(403, "FORBIDDEN");
      if (call.header("if-match") !== `"${saved.version}"`)
        return refuse(412, "PRECONDITION_FAILED");
      const next = sent();
      for (const copies of ["customerCopies", "kitchenCopies"])
        if (!(next[copies] >= 0 && next[copies] <= 5))
          return refuse(400, "VALIDATION_FAILED", [
            { field: copies, message: "must be between 0 and 5" },
          ]);
      Object.assign(saved, next, { version: saved.version + 1 });
    }
    const { version, ...body } = saved;
    send(200, body, { ETag: `"${version}"` });
    return true;
  }

  const match =
    /^(GET|POST|DELETE) \/locations\/([^/]+)\/printers(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(
      route,
    );
  if (!match) return false;
  const [, method, locationId, printerId, action] = match;
  const list = printers.get(locationId) ?? [];
  printers.set(locationId, list);
  const manager = role === "MANAGER" || role === "OWNER";

  if (!printerId) {
    if (method === "GET") {
      send(200, {
        content: list.map(shown),
        page: {
          size: 50,
          number: 0,
          totalElements: list.length,
          totalPages: 1,
        },
      });
      return true;
    }
    if (method !== "POST") return false;
    if (!manager) return refuse(403, "FORBIDDEN");
    const { cpuId, name, role: prints } = sent();
    if (!/^(?!Prn)[A-Za-z0-9_-]{1,64}$/.test(cpuId ?? ""))
      return refuse(400, "VALIDATION_FAILED", [
        { field: "cpuId", message: "This is not a CPU ID." },
      ]);
    for (const others of printers.values())
      if (others.some((one) => one.cpuId === cpuId))
        return refuse(409, "PRINTER_ALREADY_ADDED");
    const printer: Printer = {
      id: uuid(750 + added),
      name,
      role: prints,
      cpuId,
      claimed: false,
      online: false,
      problems: [],
      code: codes[0],
    };
    added += 1;
    list.push(printer);
    send(201, shown(printer));
    return true;
  }

  const printer = list.find((one) => one.id === printerId);
  if (!printer) return refuse(404, "NOT_FOUND");
  if (!action) {
    if (method === "GET") {
      send(200, shown(printer));
      return true;
    }
    if (method !== "DELETE") return false;
    if (!manager) return refuse(403, "FORBIDDEN");
    list.splice(list.indexOf(printer), 1);
    send(204);
    return true;
  }
  if (method !== "POST") return false;
  if (action === "test-print") {
    if (!printer.claimed) return refuse(409, "PRINTER_NOT_CLAIMED");
    testPages.push(printer.name);
    send(202);
    return true;
  }
  if (!manager) return refuse(403, "FORBIDDEN");
  if (action === "claim-code") {
    if (printer.claimed) return refuse(409, "PRINTER_ALREADY_CLAIMED");
    // A new code replaces the last one.
    printer.code =
      codes[(codes.indexOf(printer.code ?? "") + 1) % codes.length];
    send(202);
    return true;
  }
  if (action === "claim") {
    if (printer.claimed) return refuse(409, "PRINTER_ALREADY_CLAIMED");
    // A printer that never connected has printed no code to type in.
    if (!printer.online || sent().code !== printer.code)
      return refuse(422, "PRINTER_CLAIM_CODE_REJECTED");
    printer.claimed = true;
    printer.code = undefined;
    send(200, shown(printer));
    return true;
  }
  if (action === "broker-login") {
    if (!printer.claimed) return refuse(409, "PRINTER_NOT_CLAIMED");
    send(200, {
      username: printer.cpuId,
      password: "stand-in-broker-password",
      host: "printers.example.test",
      port: 8883,
      tls: true,
    });
    return true;
  }
  return false;
}
