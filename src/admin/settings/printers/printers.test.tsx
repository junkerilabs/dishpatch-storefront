import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import type { PrinterResponse } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { Printers } from "./printers";

const refuse = (status: number, code: string) =>
  HttpResponse.json(
    { code, status, title: code },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

let printers: PrinterResponse[];
let autoAccept: boolean;
let settings: Record<string, unknown> & { version: number };
let calls: string[];
let saves: { body: Record<string, unknown>; version: string | null }[];
/** The code on the slip the printer printed last. */
let code: string;

beforeEach(() => {
  printers = [
    {
      id: "kitchen",
      name: "Kitchen",
      role: "KITCHEN",
      cpuId: "60A44C3B0F12",
      claimed: true,
      online: true,
      lastSeenAt: minutesAgo(0),
      connection: "ETHERNET",
      problems: [],
    },
  ];
  autoAccept = false;
  settings = {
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
      hiddenSections: [],
    },
    version: 4,
  };
  calls = [];
  saves = [];
  code = "48201937";
  const find = (id: unknown) => printers.find((one) => one.id === id);
  server.use(
    http.get("*/api/v1/admin/locations/:id", () =>
      HttpResponse.json({
        id: "loc",
        name: "Maple Avenue",
        timeZone: "America/Chicago",
        autoAcceptOrders: autoAccept,
      }),
    ),
    http.get("*/api/v1/locations/loc/printers", () =>
      HttpResponse.json({ content: printers }),
    ),
    http.post("*/api/v1/locations/loc/printers", async ({ request }) => {
      const body = (await request.json()) as PrinterResponse;
      calls.push(`add ${body.cpuId} ${body.name} ${body.role}`);
      if (printers.some((one) => one.cpuId === body.cpuId))
        return refuse(409, "PRINTER_ALREADY_ADDED");
      const added = { ...body, id: "new", claimed: false, online: false };
      printers = [...printers, added];
      return HttpResponse.json(added, { status: 201 });
    }),
    http.get("*/api/v1/locations/loc/printers/:id", ({ params }) =>
      HttpResponse.json(find(params.id)),
    ),
    http.delete("*/api/v1/locations/loc/printers/:id", ({ params }) => {
      calls.push(`remove ${params.id}`);
      printers = printers.filter((one) => one.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(
      "*/api/v1/locations/loc/printers/:id/claim-code",
      ({ params }) => {
        calls.push(`new code ${params.id}`);
        code = "73016645";
        return new HttpResponse(null, { status: 202 });
      },
    ),
    http.post(
      "*/api/v1/locations/loc/printers/:id/claim",
      async ({ params, request }) => {
        const body = (await request.json()) as { code: string };
        calls.push(`claim ${params.id} ${body.code}`);
        if (body.code !== code)
          return refuse(422, "PRINTER_CLAIM_CODE_REJECTED");
        printers = printers.map((one) =>
          one.id === params.id ? { ...one, claimed: true, online: true } : one,
        );
        return HttpResponse.json(find(params.id));
      },
    ),
    http.post(
      "*/api/v1/locations/loc/printers/:id/test-print",
      ({ params }) => {
        calls.push(`test ${params.id}`);
        if (!find(params.id)?.claimed)
          return refuse(409, "PRINTER_NOT_CLAIMED");
        return new HttpResponse(null, { status: 202 });
      },
    ),
    http.post(
      "*/api/v1/locations/loc/printers/:id/broker-login",
      ({ params }) => {
        calls.push(`login ${params.id}`);
        return HttpResponse.json({
          username: "60A44C3B0F12",
          password: "a-new-password",
          host: "printers.example.test",
          port: 8883,
          tls: true,
        });
      },
    ),
    http.get("*/api/v1/locations/loc/printer-settings", () => {
      const { version, ...body } = settings;
      return HttpResponse.json(body, { headers: { ETag: `"${version}"` } });
    }),
    http.put("*/api/v1/locations/loc/printer-settings", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      const version = request.headers.get("If-Match");
      saves.push({ body, version });
      if (version !== `"${settings.version}"`)
        return refuse(412, "PRECONDITION_FAILED");
      settings = { ...body, version: settings.version + 1 };
      return HttpResponse.json(body, {
        headers: { ETag: `"${settings.version}"` },
      });
    }),
  );
});

const show = () =>
  render(
    <Providers>
      <Printers locationId="loc" />
    </Providers>,
  );
const row = async (name: string) => {
  const list = await screen.findByRole("list", { name: "Printers" });
  const item = within(list)
    .getAllByRole("listitem")
    .find((one) => within(one).queryByText(name));
  if (!item) throw new Error(`No printer called ${name}`);
  return within(item);
};

describe("the list of printers", () => {
  it("shows a printer that can print as online", async () => {
    show();
    const kitchen = await row("Kitchen");
    expect(kitchen.getByText("Online")).toBeVisible();
    expect(kitchen.getByText(/Last seen .*, Ethernet/)).toBeVisible();
    expect(kitchen.getByText("60A44C3B0F12")).toBeVisible();
  });

  it("says a printer is offline, for how long, and what to check", async () => {
    printers = [{ ...printers[0], online: false, lastSeenAt: minutesAgo(125) }];
    show();
    const kitchen = await row("Kitchen");
    expect(kitchen.getByText("Offline")).toBeVisible();
    expect(
      kitchen.getByText(
        "Offline for 2 hours. Check the power and network cables.",
      ),
    ).toBeVisible();
  });

  it.each([
    ["OUT_OF_PAPER", "Out of paper", /Load a new roll and close the cover\./],
    ["COVER_OPEN", "Cover open", /Close the cover until it clicks\./],
    ["OVERHEATED", "Overheated", /Let it cool for a few minutes\./],
    ["CUTTER_ERROR", "Cutter jam", /clear any jammed paper/],
    ["OTHER_ERROR", "Printer error", /contact Heyord support/],
  ] as const)(
    "says what to do when the printer reports %s",
    async (problem, label, advice) => {
      printers = [{ ...printers[0], problems: [problem] }];
      show();
      const kitchen = await row("Kitchen");
      expect(kitchen.getAllByText(label, { exact: false })[0]).toBeVisible();
      expect(kitchen.getByText(advice)).toBeVisible();
      expect(kitchen.queryByText("Online")).toBeNull();
    },
  );

  it("says so when there is no printer", async () => {
    printers = [];
    show();
    expect(await screen.findByText("No printers yet.")).toBeVisible();
  });

  it("says so when the printers cannot be read, and tries again", async () => {
    let fail = true;
    server.use(
      http.get("*/api/v1/locations/loc/printers", () =>
        fail
          ? refuse(500, "INTERNAL")
          : HttpResponse.json({ content: printers }),
      ),
    );
    show();
    expect(
      await screen.findByText("Printers could not be loaded"),
    ).toBeVisible();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect((await row("Kitchen")).getByText("Online")).toBeVisible();
  });
});

describe("a test print", () => {
  it("sends a test page and says so", async () => {
    show();
    const kitchen = await row("Kitchen");
    await userEvent.click(
      kitchen.getByRole("button", { name: "Print test on Kitchen" }),
    );
    expect(
      await kitchen.findByText("Test page sent to Kitchen."),
    ).toBeVisible();
    expect(calls).toEqual(["test kitchen"]);
  });

  it("says what stands in the way when the printer has no paper", async () => {
    printers = [{ ...printers[0], problems: ["OUT_OF_PAPER"] }];
    show();
    const kitchen = await row("Kitchen");
    await userEvent.click(
      kitchen.getByRole("button", { name: "Print test on Kitchen" }),
    );
    expect(
      await kitchen.findByText("Kitchen may not be able to print"),
    ).toBeVisible();
  });

  it("says why when the backend refuses it", async () => {
    server.use(
      http.post("*/api/v1/locations/loc/printers/:id/test-print", () =>
        refuse(403, "FORBIDDEN"),
      ),
    );
    show();
    const kitchen = await row("Kitchen");
    await userEvent.click(
      kitchen.getByRole("button", { name: "Print test on Kitchen" }),
    );
    expect(await kitchen.findByText("Test page not sent")).toBeVisible();
    expect(kitchen.getByText("Your role does not allow this.")).toBeVisible();
  });
});

describe("adding a printer", () => {
  const next = (name: string | RegExp) =>
    userEvent.click(screen.getByRole("button", { name }));

  it("goes step by step: plug in, name it, support connects it, the code, a test page", async () => {
    show();
    await row("Kitchen");
    await next("Add printer");
    expect(screen.getByText("Step 1 of 5: Plug in")).toBeVisible();
    expect(screen.getByText(/Print a self-test page/)).toBeVisible();

    await next("Next");
    expect(screen.getByText("Step 2 of 5: Name")).toBeVisible();
    await userEvent.type(screen.getByLabelText("CPU ID"), "60A44C3B0F99");
    await userEvent.type(screen.getByLabelText("Name"), "Counter");
    await userEvent.click(
      screen.getByLabelText("Receipts", { selector: "input" }),
    );
    await next("Add printer");

    // The first login comes from support, never from this screen.
    expect(await screen.findByText("Step 3 of 5: Connect")).toBeVisible();
    expect(screen.getByText("Contact Heyord support")).toBeVisible();
    expect(
      screen.getByText(/Send them the CPU ID to get a login/),
    ).toBeVisible();
    expect(
      within(screen.getByText(/^CPU ID:/)).getByText("60A44C3B0F99"),
    ).toBeVisible();
    expect(calls).toEqual(["add 60A44C3B0F99 Counter RECEIPT"]);
    expect(calls.some((call) => call.startsWith("login"))).toBe(false);

    await next("Enter code");
    expect(screen.getByText("Step 4 of 5: Enter code")).toBeVisible();
    await userEvent.type(screen.getByLabelText("Printer code"), "4820 1937");
    await next("Continue");

    expect(await screen.findByText("Step 5 of 5: Print test")).toBeVisible();
    await next("Print test");
    expect(await screen.findByText("Test page sent to Counter.")).toBeVisible();
    expect(calls).toEqual([
      "add 60A44C3B0F99 Counter RECEIPT",
      "claim new 48201937",
      "test new",
    ]);

    await userEvent.click(screen.getAllByRole("button", { name: "Done" })[0]);
    expect(screen.queryByText(/Step 5 of 5/)).toBeNull();
    expect((await row("Counter")).getByText("Online")).toBeVisible();
  });

  it("asks for a CPU ID and a name before it adds anything", async () => {
    show();
    await row("Kitchen");
    await next("Add printer");
    await next("Next");
    await next("Add printer");
    expect(
      await screen.findByText("Enter the CPU ID from the self-test page."),
    ).toBeVisible();
    expect(screen.getByText("Enter a name, such as Kitchen.")).toBeVisible();
    expect(calls).toEqual([]);
  });

  it("says so when the restaurant already has this printer", async () => {
    show();
    await row("Kitchen");
    await next("Add printer");
    await next("Next");
    await userEvent.type(screen.getByLabelText("CPU ID"), "60A44C3B0F12");
    await userEvent.type(screen.getByLabelText("Name"), "Again");
    await next("Add printer");
    expect(
      await screen.findByText("This printer is already added."),
    ).toBeVisible();
    expect(screen.getByText("Step 2 of 5: Name")).toBeVisible();
  });

  it("prints a code again when the first ran out, and takes the new one", async () => {
    printers = [
      ...printers,
      {
        id: "half",
        name: "Bar",
        role: "RECEIPT",
        cpuId: "60A44C3B0F55",
        claimed: false,
        online: true,
      },
    ];
    show();
    const bar = await row("Bar");
    expect(bar.getByText("Not set up")).toBeVisible();
    expect(bar.queryByRole("button", { name: /Print test/ })).toBeNull();
    await userEvent.click(
      bar.getByRole("button", { name: "Finish setting up Bar" }),
    );
    // A printer added earlier starts at the support step.
    expect(screen.getByText("Step 3 of 5: Connect")).toBeVisible();
    await next("Enter code");

    code = "00000000";
    await userEvent.type(screen.getByLabelText("Printer code"), "48201937");
    await next("Continue");
    expect(
      await screen.findByText(/The code is wrong or expired/),
    ).toBeVisible();

    await next("Print new code");
    expect(await screen.findByText(/A new code is printing/)).toBeVisible();
    await userEvent.clear(screen.getByLabelText("Printer code"));
    await userEvent.type(screen.getByLabelText("Printer code"), "73016645");
    await next("Continue");
    expect(await screen.findByText("Step 5 of 5: Print test")).toBeVisible();
    expect(calls).toEqual([
      "claim half 48201937",
      "new code half",
      "claim half 73016645",
    ]);
  });

  it("asks for all eight digits before it tries a code", async () => {
    printers = [{ ...printers[0], id: "half", claimed: false }];
    show();
    await userEvent.click(
      (await row("Kitchen")).getByRole("button", { name: /Finish setting up/ }),
    );
    await next("Enter code");
    await userEvent.type(screen.getByLabelText("Printer code"), "123");
    await next("Continue");
    expect(screen.getByText("Enter the 8-digit code.")).toBeVisible();
    expect(calls).toEqual([]);
  });

  it("can print the code again from the support step", async () => {
    printers = [{ ...printers[0], id: "half", claimed: false }];
    show();
    await userEvent.click(
      (await row("Kitchen")).getByRole("button", { name: /Finish setting up/ }),
    );
    await next("Reprint code");
    expect(await screen.findByText(/^Code sent\./)).toBeVisible();
    expect(calls).toEqual(["new code half"]);
  });
});

describe("a printer's row", () => {
  it("gives a set-up printer a new login, shown once", async () => {
    show();
    const kitchen = await row("Kitchen");
    await userEvent.click(
      kitchen.getByRole("button", { name: "New login for Kitchen" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText(
        /stop printing until you enter the new password/,
      ),
    ).toBeVisible();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Generate login" }),
    );
    expect(await kitchen.findByText("a-new-password")).toBeVisible();
    expect(kitchen.getByText("printers.example.test")).toBeVisible();
    expect(kitchen.getByText(/It won’t be shown again/)).toBeVisible();
    await userEvent.click(kitchen.getByRole("button", { name: "Done" }));
    expect(kitchen.queryByText("a-new-password")).toBeNull();
    expect(calls).toEqual(["login kitchen"]);
  });

  it("removes a printer after asking", async () => {
    show();
    const kitchen = await row("Kitchen");
    await userEvent.click(
      kitchen.getByRole("button", { name: "Remove Kitchen" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/It will stop printing/)).toBeVisible();
    expect(calls).toEqual([]);
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remove printer" }),
    );
    expect(await screen.findByText("No printers yet.")).toBeVisible();
    expect(calls).toEqual(["remove kitchen"]);
  });
});

describe("the print settings", () => {
  it("explains that placed and accepted print together where orders accept themselves", async () => {
    autoAccept = true;
    show();
    expect(
      await screen.findByText(/both options print at the same time/),
    ).toBeVisible();
    await userEvent.click(screen.getByLabelText("When an order is accepted"));
    expect(
      screen.getByText(/both options print at the same time/),
    ).toBeVisible();
  });

  it("says what each choice means where staff accept by hand", async () => {
    show();
    expect(
      await screen.findByText(/Tickets print before staff accept the order/),
    ).toBeVisible();
    await userEvent.click(screen.getByLabelText("When an order is accepted"));
    expect(
      screen.getByText("Nothing prints until staff accept the order."),
    ).toBeVisible();
    await userEvent.click(screen.getByLabelText("Off"));
    expect(
      screen.getByText("Staff must print each ticket from the order."),
    ).toBeVisible();
  });

  it("saves when it prints, the copies, large text and what a receipt leaves out", async () => {
    show();
    await userEvent.click(
      await screen.findByLabelText("When an order is accepted"),
    );
    await userEvent.selectOptions(screen.getByLabelText("Order tickets"), "2");
    await userEvent.selectOptions(
      screen.getByLabelText("Receipts", { selector: "select" }),
      "0",
    );
    await userEvent.click(
      screen.getByRole("switch", { name: "Large font size for items" }),
    );
    await userEvent.click(screen.getByLabelText("Item prices"));
    await userEvent.click(screen.getByLabelText("Guest phone"));
    await userEvent.type(
      screen.getByLabelText("Footer text (optional)"),
      "See you soon",
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/^Saved\./)).toBeVisible();
    expect(saves).toEqual([
      {
        version: '"4"',
        body: {
          autoPrint: "ON_ACCEPTED",
          kitchenCopies: 2,
          customerCopies: 0,
          // Not on the screen, so sent back as they came.
          charset: "WINDOWS_1252",
          codeTable: 16,
          receipt: {
            headerText: "",
            footerText: "See you soon",
            fullCustomerName: false,
            largeItems: true,
            hiddenSections: ["CUSTOMER_PHONE", "ITEM_PRICES"],
          },
        },
      },
    ]);
  });

  it("warns when no order ticket would print automatically", async () => {
    show();
    await userEvent.selectOptions(
      await screen.findByLabelText("Order tickets"),
      "0",
    );
    expect(
      screen.getByText("Order tickets won’t print automatically."),
    ).toBeVisible();
  });

  it("keeps what was chosen when someone else saved first, and saves on the newer version", async () => {
    show();
    await userEvent.click(
      await screen.findByRole("switch", { name: "Large font size for items" }),
    );
    settings.version = 5;
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Someone else changed this")).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", { name: /Load the newer version/ }),
    );
    await waitFor(() =>
      expect(screen.queryByText("Someone else changed this")).toBeNull(),
    );
    expect(
      screen.getByRole("switch", { name: "Large font size for items" }),
    ).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/^Saved\./)).toBeVisible();
    expect(saves.map((save) => save.version)).toEqual(['"4"', '"5"']);
  });

  it("says so when the settings cannot be read", async () => {
    server.use(
      http.get("*/api/v1/locations/loc/printer-settings", () =>
        refuse(500, "INTERNAL"),
      ),
    );
    show();
    expect(
      await screen.findByText("Print settings could not be loaded"),
    ).toBeVisible();
  });
});
