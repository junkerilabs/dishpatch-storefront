"use client";

import { ChevronDown, GripVerticalIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { etagOf, ifMatch } from "@/api/etag";
import {
  createSitePreviewLink,
  publishSiteDesign,
  saveSiteDesignDraft,
  useGetManagedSiteDesign,
} from "@/api/generated/endpoints/admin-site-design-controller/admin-site-design-controller";
import type { ManagedSiteDesignResponse } from "@/api/generated/model";
import { Button, buttonClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { Field, Select } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Switch } from "@/components/admin/switch";
import { formatDate } from "@/lib/format";
import { platformName } from "@/lib/platform";
import { useReorder } from "../menu/use-reorder";
import { isEditConflict, problemText } from "../problems";
import { useUnsavedChanges } from "../use-unsaved-changes";
import { type Dish, Fields, Items, Pictures } from "./design-fields";
import {
  addableSections,
  checkDraft,
  contentOf,
  type Draft,
  type DraftErrors,
  type DraftSection,
  draftOf,
  isOperatorBlock,
  lastChangeWords,
  MOST_SECTIONS,
  newSection,
  notDrawnYet,
  sameDraft,
  sectionFields,
  sectionName,
  topFields,
} from "./design-rules";

const handleClass =
  "inline-flex h-11 w-8 flex-none cursor-grab touch-none items-center justify-center border-0 bg-transparent p-0 text-mut opacity-70 hover:opacity-100 disabled:cursor-not-allowed disabled:opacity-30 [&_svg]:size-5";
const day: Intl.DateTimeFormatOptions = { dateStyle: "long" };

/**
 * What the home page shows: its top, and its sections in order, each on or
 * off. Changes wait as a draft until the owner publishes them; how the page
 * looks is not changed here.
 */
export function HomePage({
  owner,
  uploadOrigin,
  dishes,
  timeZone,
}: {
  owner: boolean;
  uploadOrigin: string;
  /** The menu's dishes, for the fields that name one. */
  dishes: Dish[];
  timeZone: string | undefined;
}) {
  const found = useGetManagedSiteDesign();
  const [design, setDesign] = useState<ManagedSiteDesignResponse>();
  const [tag, setTag] = useState<string>();
  // The draft as the server has it, and as the form has it.
  const [saved, setSaved] = useState<Draft>();
  const [draft, setDraft] = useState<Draft>();
  const [errors, setErrors] = useState<DraftErrors>({});
  const [open, setOpen] = useState<string>();
  const [adding, setAdding] = useState<string>(addableSections[0].value);
  const [busy, setBusy] = useState<"save" | "publish" | "preview">();
  const [done, setDone] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [changedElsewhere, setChangedElsewhere] = useState(false);
  const [preview, setPreview] = useState<{ token: string; until: string }>();

  /** Takes the server's answer. The form keeps what was typed, if asked. */
  const take = (
    response: { data: ManagedSiteDesignResponse; headers: Headers },
    keepTyped = false,
  ) => {
    const fresh = draftOf(response.data.draft ?? response.data.published);
    setDesign(response.data);
    setTag(etagOf(response));
    setSaved(fresh);
    if (!keepTyped) setDraft(fresh);
  };
  const loaded = found.data;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the first answer fills the form; a later one does not undo typing
  useEffect(() => {
    if (loaded && !draft) take(loaded);
  }, [loaded]);

  const dirty =
    draft !== undefined && saved !== undefined && !sameDraft(draft, saved);
  useUnsavedChanges(dirty);

  const sections = draft?.sections ?? [];
  // An operator's block goes by the name the operator gave it.
  const nameOf = (section: DraftSection) =>
    (isOperatorBlock(section.type) &&
      design?.htmlBlocks?.find((one) => one.id === section.blockId)?.name) ||
    sectionName(section.type);
  const order = useReorder({
    items: sections.map((section) => ({
      id: section.key,
      name: nameOf(section),
    })),
    disabled: !owner || sections.length < 2,
    // The new order is part of the draft: it is saved with it.
    onSave: async (keys) => {
      setDraft(
        (now) =>
          now && {
            ...now,
            sections: keys.flatMap(
              (key) => now.sections.find((one) => one.key === key) ?? [],
            ),
          },
      );
    },
  });

  if (found.isError && !design)
    return (
      <Card aria-labelledby="site-home" className="min-w-0">
        <CardHead id="site-home" title="Home page" />
        <div className="px-4 pb-4">
          <ProblemNotice
            title="Home page could not be loaded"
            error={found.error}
            onRetry={() => found.refetch()}
          />
        </div>
      </Card>
    );
  if (!draft || !design)
    return (
      <Card aria-labelledby="site-home" className="min-w-0">
        <CardHead id="site-home" title="Home page" />
        <p className="text-mut px-4 pb-4" aria-busy>
          Loading home page…
        </p>
      </Card>
    );

  const setSection = (key: string, change: Partial<DraftSection>) =>
    setDraft({
      ...draft,
      sections: draft.sections.map((one) =>
        one.key === key ? { ...one, ...change } : one,
      ),
    });
  const shared = { errors, dishes, uploadOrigin };

  /** The newest version is loaded; what was typed stays in the form. */
  async function loadNewest() {
    const fresh = await found.refetch();
    if (fresh.data) take(fresh.data, true);
    setChangedElsewhere(true);
  }

  async function saveDraft() {
    if (!draft) return undefined;
    const wrong = checkDraft(draft);
    setErrors(wrong);
    if (Object.keys(wrong).length > 0) {
      setProblem("Fix the marked fields.");
      // Open the first section with something wrong in it.
      const at = Object.keys(wrong)
        .map((path) => /^sections\.(\d+)/.exec(path)?.[1])
        .find(Boolean);
      setOpen(
        at !== undefined
          ? draft.sections[Number(at)]?.key
          : Object.keys(wrong).some((path) => path.startsWith("top"))
            ? "top"
            : open,
      );
      return undefined;
    }
    const response = await saveSiteDesignDraft(contentOf(draft), ifMatch(tag));
    setDesign(response.data);
    setTag(etagOf(response));
    setSaved(draft);
    return etagOf(response);
  }

  async function run(what: "save" | "publish") {
    setDone(undefined);
    setProblem(undefined);
    setChangedElsewhere(false);
    setBusy(what);
    try {
      let version = tag;
      if (dirty || what === "save") {
        version = await saveDraft();
        if (!version) return;
      }
      if (what === "publish") {
        const response = await publishSiteDesign(ifMatch(version));
        setDesign(response.data);
        setTag(etagOf(response));
        setDone("Published.");
      } else setDone("Draft saved. Publish it to update your site.");
      setPreview(undefined);
    } catch (error) {
      if (isEditConflict(error)) await loadNewest();
      else setProblem(problemText(error));
    } finally {
      setBusy(undefined);
    }
  }

  async function makePreview() {
    setProblem(undefined);
    setBusy("preview");
    try {
      const { data } = await createSitePreviewLink();
      if (data.token)
        setPreview({ token: data.token, until: data.expiresAt ?? "" });
    } catch (error) {
      setProblem(problemText(error));
    } finally {
      setBusy(undefined);
    }
  }

  const waiting = design.unpublishedChanges === true;
  const changed = lastChangeWords(design, (instant) =>
    formatDate(instant, timeZone, day),
  );
  const top = { ...shared, path: "top", of: "top of page" };
  return (
    <Card aria-labelledby="site-home" className="min-w-0">
      <CardHead id="site-home" title="Home page">
        <span className="flex flex-wrap justify-end gap-1.5">
          {dirty ? <Chip tone="warn">Unsaved</Chip> : null}
          {waiting ? (
            <Chip tone="warn">Unpublished changes</Chip>
          ) : design.publishedAt ? (
            <Chip tone="ok">Published</Chip>
          ) : null}
        </span>
      </CardHead>
      <div className="grid gap-3 px-4 pb-3">
        <p className="text-mut text-[13px]">
          {design.publishedAt
            ? `Published ${formatDate(design.publishedAt, timeZone, day)}.`
            : "Not published yet. Guests see the default home page."}{" "}
          {changed ? `${changed}.` : ""}
        </p>
        {!owner ? (
          <Notice
            tone="info"
            quiet
            title="Only an owner can edit the home page"
          />
        ) : null}
        {changedElsewhere ? (
          <Notice tone="warn" title="The design changed while you were editing">
            <p>Your changes aren’t saved yet. Save again.</p>
          </Notice>
        ) : null}
        {done ? (
          <Notice tone="ok" title={done}>
            {null}
          </Notice>
        ) : null}
        {problem ? (
          <Notice title="Home page not saved">
            <p>{problem}</p>
          </Notice>
        ) : null}
        {errors.sections ? (
          <Notice title={errors.sections}>{null}</Notice>
        ) : null}
      </div>

      <p role="status" className="sr-only">
        {order.said}
      </p>
      <p id="site-move-help" className="sr-only">
        Drag, or press the up and down arrow keys.
      </p>
      <ul
        aria-label="Home page sections"
        className="m-0 list-none p-0"
        ref={(node) => {
          order.container.current = node;
        }}
      >
        <li className="border-line border-t">
          <RowHead
            name="Top of page"
            open={open === "top"}
            onToggle={() => setOpen(open === "top" ? undefined : "top")}
            owner={owner}
            wrong={Object.keys(errors).some((path) => path.startsWith("top"))}
          />
          {open === "top" && owner ? (
            <div className="grid gap-4 px-4 pb-4">
              <Fields
                fields={topFields}
                values={draft.top.values}
                onChange={(name, value) =>
                  setDraft({
                    ...draft,
                    top: {
                      ...draft.top,
                      values: { ...draft.top.values, [name]: value },
                    },
                  })
                }
                shared={top}
              />
              {topFields
                .filter((field) => field.control === "pictures")
                .map((field) => (
                  <Pictures
                    key={field.name}
                    field={field}
                    values={draft.top.imageUrls}
                    onChange={(imageUrls) =>
                      setDraft({ ...draft, top: { ...draft.top, imageUrls } })
                    }
                    shared={top}
                  />
                ))}
            </div>
          ) : null}
        </li>
        {order.order.map(({ id }) => {
          const index = sections.findIndex((one) => one.key === id);
          const section = sections[index];
          if (!section) return null;
          const block = isOperatorBlock(section.type);
          const name = nameOf(section);
          const path = `sections.${index}`;
          const here = { ...shared, path, of: name };
          return (
            <li
              key={section.key}
              data-reorder-row=""
              data-section={section.type}
              className={`border-line border-t ${order.dragging === section.key ? "bg-soft" : ""}`}
            >
              <RowHead
                name={name}
                open={open === section.key}
                onToggle={() =>
                  setOpen(open === section.key ? undefined : section.key)
                }
                owner={owner}
                wrong={Object.keys(errors).some(
                  (at) => at === path || at.startsWith(`${path}.`),
                )}
                off={!section.enabled}
                notDrawn={notDrawnYet(section.type)}
                addedBy={block ? platformName : undefined}
                handle={
                  owner ? (
                    <button
                      type="button"
                      aria-label={`Move ${name}`}
                      aria-describedby="site-move-help"
                      className={handleClass}
                      {...order.handle({ id: section.key, name })}
                    >
                      <GripVerticalIcon aria-hidden="true" />
                    </button>
                  ) : null
                }
              >
                <Switch
                  label={`Show ${name} on the home page`}
                  checked={section.enabled}
                  disabled={!owner}
                  onClick={() =>
                    setSection(section.key, { enabled: !section.enabled })
                  }
                />
              </RowHead>
              {open === section.key && owner && !block ? (
                <div className="grid gap-4 px-4 pb-4">
                  <Fields
                    fields={sectionFields}
                    values={section.values}
                    onChange={(field, value) =>
                      setSection(section.key, {
                        values: { ...section.values, [field]: value },
                      })
                    }
                    shared={here}
                  />
                  {sectionFields
                    .filter((field) => field.control === "items")
                    .map((field) => (
                      <Items
                        key={field.name}
                        field={field}
                        items={section.items}
                        onChange={(items) => setSection(section.key, { items })}
                        shared={here}
                      />
                    ))}
                  <div>
                    <Button
                      small
                      variant="danger"
                      onClick={() => {
                        setDraft({
                          ...draft,
                          sections: draft.sections.filter(
                            (one) => one.key !== section.key,
                          ),
                        });
                        setOpen(undefined);
                      }}
                    >
                      Remove section
                    </Button>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {sections.length === 0 ? (
        <p className="text-ink2 border-line border-t px-4 py-3 text-sm">
          No sections yet.
        </p>
      ) : null}

      <div className="border-line grid gap-3 border-t px-4 py-4">
        {owner ? (
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Add section" className="min-w-48">
              {(props) => (
                <Select
                  {...props}
                  value={adding}
                  onChange={(event) => setAdding(event.target.value)}
                >
                  {addableSections.map((one) => (
                    <option key={one.value} value={one.value}>
                      {one.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Button
              disabled={sections.length >= MOST_SECTIONS}
              onClick={() => {
                const added = newSection(adding);
                setDraft({ ...draft, sections: [...draft.sections, added] });
                setOpen(added.key);
              }}
            >
              Add
            </Button>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          {owner ? (
            <>
              <Button
                variant="primary"
                busy={busy === "publish"}
                disabled={busy !== undefined || (!dirty && !waiting)}
                onClick={() => void run("publish")}
              >
                Publish
              </Button>
              <Button
                busy={busy === "save"}
                disabled={busy !== undefined || !dirty}
                onClick={() => void run("save")}
              >
                Save draft
              </Button>
            </>
          ) : null}
          <Button
            busy={busy === "preview"}
            disabled={busy !== undefined}
            onClick={() => void makePreview()}
          >
            Preview draft
          </Button>
        </div>
        {dirty ? (
          <p className="text-mut text-[13px]">
            Save the draft to preview your latest changes.
          </p>
        ) : null}
        {preview ? (
          <Notice tone="info" title="Preview ready">
            <p>
              <a
                href={`/preview/${encodeURIComponent(preview.token)}`}
                target="_blank"
                rel="noreferrer"
                className={buttonClass("outline", true)}
              >
                Open preview
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </p>
            <p className="mt-2">
              Private link. Expires{" "}
              {preview.until
                ? `at ${formatDate(preview.until, timeZone, { timeStyle: "short" })}`
                : "in 1 hour"}
              .
            </p>
          </Notice>
        ) : null}
      </div>
    </Card>
  );
}

function RowHead({
  name,
  open,
  onToggle,
  owner,
  wrong,
  off = false,
  notDrawn = false,
  addedBy,
  handle,
  children,
}: {
  name: string;
  open: boolean;
  onToggle: () => void;
  owner: boolean;
  wrong: boolean;
  off?: boolean;
  notDrawn?: boolean;
  /** Who placed it, when the owner can move and hide it but not change it. */
  addedBy?: string;
  handle?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-14 flex-wrap items-center gap-x-2 gap-y-1 py-1 pr-4 pl-1">
      {handle ?? <span className="w-8 flex-none" />}
      <p className="min-w-0 flex-1 font-bold">
        {name} {off ? <Chip>Off</Chip> : null}{" "}
        {notDrawn ? <Chip tone="info">Not on your site yet</Chip> : null}{" "}
        {addedBy ? <Chip tone="info">Added by {addedBy}</Chip> : null}{" "}
        {wrong ? <Chip tone="bad">Needs fixing</Chip> : null}
        {addedBy && owner ? (
          <span className="text-ink2 block text-sm font-normal">
            Contact {addedBy} support to edit this.
          </span>
        ) : null}
      </p>
      {owner && !addedBy ? (
        <Button small variant="ghost" aria-expanded={open} onClick={onToggle}>
          {open ? "Close" : "Edit"} <span className="sr-only">{name}</span>
          <ChevronDown
            aria-hidden="true"
            className={`size-4 ${open ? "rotate-180" : ""}`}
          />
        </Button>
      ) : null}
      {children}
    </div>
  );
}
