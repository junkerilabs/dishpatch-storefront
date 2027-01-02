import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, it } from "vitest";
import type { EmailOrderSourcesRequest } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { EmailSources } from "./email-sources";

let modes: EmailOrderSourcesRequest;
let version: number;
let saves: EmailOrderSourcesRequest[];
const since = "2027-01-01T23:12:00Z";

beforeEach(() => {
  modes = { website: "LIST_ONLY", doordash: "OFF", grubhub: "LIVE" };
  version = 3;
  saves = [];
  const answer = () =>
    HttpResponse.json(
      {
        website: { mode: modes.website, since },
        doordash: { mode: modes.doordash },
        grubhub: { mode: modes.grubhub, since },
      },
      { headers: { ETag: `"${version}"` } },
    );
  server.use(
    http.get("*/api/v1/locations/loc/email-order-sources", answer),
    http.put(
      "*/api/v1/locations/loc/email-order-sources",
      async ({ request }) => {
        if (request.headers.get("If-Match") !== `"${version}"`)
          return HttpResponse.json(
            { code: "PRECONDITION_FAILED", status: 412, title: "Changed" },
            {
              status: 412,
              headers: { "Content-Type": "application/problem+json" },
            },
          );
        modes = (await request.json()) as EmailOrderSourcesRequest;
        saves.push(modes);
        version += 1;
        return answer();
      },
    ),
  );
});

const show = () =>
  render(
    <Providers>
      <EmailSources locationId="loc" timeZone="America/New_York" />
    </Providers>,
  );
const place = (name: string) => screen.findByRole("group", { name });

const devicesAre = (...kinds: string[]) =>
  server.use(
    http.get("*/api/v1/admin/locations/loc/devices", () =>
      HttpResponse.json({
        content: kinds.map((kind) => ({ id: kind, name: kind, kind })),
      }),
    ),
  );

it("says when nothing reads the emails yet, and where to connect it", async () => {
  devicesAre("TILL");
  show();
  expect(await screen.findByText(/^Importer not connected\./)).toBeVisible();
  expect(
    screen.getByRole("link", { name: "Create device code" }),
  ).toHaveAttribute("href", "/admin/settings?location=loc&tab=devices");
});

it("does not say so once it is connected", async () => {
  devicesAre("TILL", "ORDER_READER");
  show();
  await place("Grubhub");
  await new Promise((done) => setTimeout(done, 100));
  expect(screen.queryByText(/not connected/)).toBeNull();
});

it("says what happens to each place's emails now", async () => {
  show();
  const website = await place("Other website");
  expect(within(website).getByRole("button", { name: "Test" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(
    screen.getByText("Emails are checked, but no orders are created."),
  ).toBeVisible();
  expect(screen.getByText(/On since Jan 1, 6:12/)).toBeVisible();
  // One that is off says so with its choice, and nothing beside it.
  const doordash = await place("DoorDash");
  expect(within(doordash).getByRole("button", { name: "Off" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getAllByRole("listitem").map((one) => one.textContent)).toEqual(
    [
      expect.stringContaining("no orders are created"),
      "DoorDashOffTestOn",
      expect.stringContaining("On since"),
    ],
  );
});

it("changes one place at once and leaves the others", async () => {
  show();
  const doordash = await place("DoorDash");
  const on = within(doordash).getByRole("button", { name: "On" });
  await userEvent.click(on);
  await expect.poll(() => on.getAttribute("aria-pressed")).toBe("true");
  expect(saves).toEqual([
    { website: "LIST_ONLY", doordash: "LIVE", grubhub: "LIVE" },
  ]);
  await userEvent.click(on);
  expect(saves).toHaveLength(1);
});

it("shows what somebody else chose meanwhile, and saves nothing over it", async () => {
  show();
  const grubhub = await place("Grubhub");
  modes = { website: "LIVE", doordash: "OFF", grubhub: "LIVE" };
  version = 4;
  await userEvent.click(within(grubhub).getByRole("button", { name: "Off" }));
  expect(await screen.findByText("Not saved")).toBeVisible();
  expect(saves).toEqual([]);
  expect(
    within(await place("Other website")).getByRole("button", {
      name: "On",
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(within(grubhub).getByRole("button", { name: "Off" }));
  await expect.poll(() => saves).toHaveLength(1);
});
