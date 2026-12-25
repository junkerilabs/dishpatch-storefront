import { zodResolver } from "@hookform/resolvers/zod";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";
import { applyFieldErrors, isEditConflict } from "@/admin/problems";
import {
  UNSAVED_QUESTION,
  useUnsavedChanges,
} from "@/admin/use-unsaved-changes";
import { etagOf, ifMatch } from "@/api/etag";
import {
  getAdminLocation,
  updateLocation,
} from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import type { UpdateLocationRequest } from "@/api/generated/model";
import { UpdateLocationBody } from "@/api/generated/zod/location-management-controller/location-management-controller.zod";
import { server } from "@/api/mock-server";
import { Button } from "./button";
import { EditConflict } from "./edit-conflict";
import { Field, Input } from "./field";
import { SearchBox } from "./filters";
import { ProblemNotice } from "./problem-notice";

const id = "7b7a3a2e-3c0d-4f0e-9a55-0f6f6f0f1a11";
const tenant = "*/api/v1/admin/locations/:id";

/** The pattern every edit form follows, on a real endpoint. */
function RenameForm({ etag: first }: { etag: string }) {
  const [etag, setEtag] = useState<string | undefined>(first);
  const [conflict, setConflict] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [saved, setSaved] = useState(false);
  const form = useForm<{ name: string }>({
    // The generated schema, cut down to the one field this form has.
    resolver: zodResolver(UpdateLocationBody.pick({ name: true })),
    defaultValues: { name: "Namche" },
  });
  useUnsavedChanges(form.formState.isDirty && !saved);

  const save = form.handleSubmit(async (values) => {
    setFailure(undefined);
    try {
      const response = await updateLocation(
        id,
        values as UpdateLocationRequest,
        ifMatch(etag),
      );
      setEtag(etagOf(response));
      setSaved(true);
      setConflict(false);
    } catch (error) {
      if (isEditConflict(error)) return setConflict(true);
      if (applyFieldErrors(error, form.setError, ["name"]).length > 0)
        setFailure(error);
      else if (!form.formState.errors.name) setFailure(error);
    }
  });

  return (
    <form onSubmit={save} noValidate>
      {conflict ? (
        <EditConflict
          onLoadNewer={async () => {
            setEtag(etagOf(await getAdminLocation(id)));
            setConflict(false);
          }}
        />
      ) : null}
      {failure ? <ProblemNotice error={failure} /> : null}
      <Field label="Name" error={form.formState.errors.name?.message}>
        {(field) => <Input {...field} {...form.register("name")} />}
      </Field>
      <Button type="submit">Save</Button>
      {saved ? <p role="status">Saved</p> : null}
      <a href="/admin/settings">Back to the list</a>
    </form>
  );
}

function put(handler: (request: Request) => Response | Promise<Response>) {
  server.use(http.put(tenant, ({ request }) => handler(request)));
}

describe("an edit form", () => {
  it("sends If-Match with the version it read", async () => {
    let seen = "";
    put((request) => {
      seen = request.headers.get("If-Match") ?? "";
      return HttpResponse.json({ id }, { headers: { ETag: '"8"' } });
    });
    render(<RenameForm etag={'"7"'} />);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Saved");
    expect(seen).toBe('"7"');
  });

  it("never sends an edit without a version", () => {
    expect(() => ifMatch(undefined)).toThrow("version is not known");
    expect(ifMatch('"7"')).toEqual({ "If-Match": '"7"' });
  });

  it("on a 412 says someone else changed it, keeps what was typed, and saves after loading the newer version", async () => {
    const versions: string[] = [];
    put((request) => {
      const version = request.headers.get("If-Match") ?? "";
      versions.push(version);
      return version === '"9"'
        ? HttpResponse.json({ id }, { headers: { ETag: '"10"' } })
        : HttpResponse.json(
            { code: "PRECONDITION_FAILED", requestId: "r" },
            {
              status: 412,
              headers: { "Content-Type": "application/problem+json" },
            },
          );
    });
    server.use(
      http.get(tenant, () =>
        HttpResponse.json(
          { id, name: "Changed by someone else" },
          { headers: { ETag: '"9"' } },
        ),
      ),
    );
    const user = userEvent.setup();
    render(<RenameForm etag={'"7"'} />);
    const name = screen.getByLabelText("Name");
    await user.clear(name);
    await user.type(name, "Namche Kitchen");
    await user.click(screen.getByRole("button", { name: "Save" }));

    const notice = await screen.findByRole("status");
    expect(notice).toHaveTextContent("Someone else changed this");
    expect(notice).toHaveTextContent("What you typed is still here");
    expect(name).toHaveValue("Namche Kitchen");

    await user.click(
      screen.getByRole("button", { name: "Load the newer version" }),
    );
    await vi.waitFor(() =>
      expect(screen.queryByText("Someone else changed this")).toBeNull(),
    );
    expect(name).toHaveValue("Namche Kitchen");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved")).toBeVisible();
    expect(versions).toEqual(['"7"', '"9"']);
  });

  it("puts the server's field errors on their fields", async () => {
    put(() =>
      HttpResponse.json(
        {
          code: "VALIDATION_FAILED",
          requestId: "r",
          errors: [{ field: "name", code: "Size", message: "Too long" }],
        },
        {
          status: 400,
          headers: { "Content-Type": "application/problem+json" },
        },
      ),
    );
    render(<RenameForm etag={'"7"'} />);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Too long")).toBeVisible();
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription(
      "Too long",
    );
    expect(screen.getByLabelText("Name")).toBeInvalid();
    expect(screen.getByLabelText("Name")).toHaveFocus();
  });

  it("checks with the generated schema before calling the server", async () => {
    let called = false;
    put(() => {
      called = true;
      return HttpResponse.json({ id });
    });
    const user = userEvent.setup();
    render(<RenameForm etag={'"7"'} />);
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "x".repeat(201));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(screen.getByLabelText("Name")).toBeInvalid());
    expect(called).toBe(false);
  });

  it("shows the request ID when a save fails for another reason", async () => {
    put(() =>
      HttpResponse.json(
        { code: "INTERNAL", requestId: "req-500" },
        {
          status: 500,
          headers: { "Content-Type": "application/problem+json" },
        },
      ),
    );
    render(<RenameForm etag={'"7"'} />);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Request ID: req-500",
    );
  });

  it("asks before leaving with unsaved changes, and not otherwise", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    render(<RenameForm etag={'"7"'} />);
    const link = screen.getByRole("link", { name: "Back to the list" });
    const leave = () => {
      const click = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
      });
      link.dispatchEvent(click);
      return click.defaultPrevented;
    };
    const unload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    // Nothing typed: nothing to ask. (jsdom itself stops the navigation.)
    leave();
    expect(confirm).not.toHaveBeenCalled();
    expect(unload()).toBe(false);

    await user.type(screen.getByLabelText("Name"), " Kitchen");
    expect(leave()).toBe(true);
    expect(confirm).toHaveBeenCalledWith(UNSAVED_QUESTION);
    expect(unload()).toBe(true);
    confirm.mockRestore();
  });
});

describe("the search box", () => {
  it("tells the list after a pause, not on every key", async () => {
    const onSearch = vi.fn();
    const user = userEvent.setup();
    render(
      <SearchBox
        label="Search dishes"
        placeholder="Dish name"
        value=""
        onSearch={onSearch}
        delay={40}
      />,
    );
    await user.type(screen.getByRole("searchbox"), "lupo");
    expect(onSearch).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onSearch).toHaveBeenCalledWith("lupo"));
    expect(onSearch).toHaveBeenCalledOnce();
  });

  it("shows the address's value when Back changes it", () => {
    const { rerender } = render(
      <SearchBox
        label="Search"
        placeholder=""
        value="lupo"
        onSearch={() => {}}
      />,
    );
    expect(screen.getByRole("searchbox")).toHaveValue("lupo");
    rerender(
      <SearchBox label="Search" placeholder="" value="" onSearch={() => {}} />,
    );
    expect(screen.getByRole("searchbox")).toHaveValue("");
  });
});
