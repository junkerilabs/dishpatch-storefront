"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ImageIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  createAnnouncement,
  deleteAnnouncement,
  getListAdminAnnouncementsQueryKey,
  listAdminAnnouncements,
  setAnnouncementImage,
  signAnnouncementImageUpload,
  updateAnnouncement,
  useListAdminAnnouncements,
} from "@/api/generated/endpoints/announcement-controller/announcement-controller";
import type { AnnouncementResponse } from "@/api/generated/model";
import { Button, linkClass } from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EditConflict } from "@/components/admin/edit-conflict";
import {
  Check,
  Field,
  Input,
  Select,
  Textarea,
} from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { Pick } from "@/components/admin/pick";
import { ProblemNotice } from "@/components/admin/problem-notice";
import {
  ANNOUNCEMENT_PREVIEW,
  ANNOUNCEMENT_PREVIEW_READY,
} from "@/storefront/announce/announcement-preview";
import { adminHref, useScreenLocation } from "../locations";
import { isEditConflict } from "../problems";
import {
  noPictureStorage,
  pictureAccept,
  pictureProblem,
  pictureRefusal,
  sendPicture,
} from "../uploads/picture";
import { useUnsavedChanges } from "../use-unsaved-changes";
import { knownTag, rememberTag, tagFor } from "./announcement-version";
import {
  type AnnouncementErrors,
  type AnnouncementForm,
  announcementFormOf,
  announcementProblem,
  announcementRequest,
  checkAnnouncement,
  days,
  emptyAnnouncement,
  frequencies,
  hasErrors,
  kinds,
  MOST_ANNOUNCEMENTS,
  placements,
  sameAnnouncement,
  withType,
} from "./website-rules";

/** Add or change one pop-up or bar of a location. */
export function AnnouncementEditor({
  announcementId,
  uploadOrigin,
}: {
  /** The announcement to change, or none to add one. */
  announcementId?: string;
  /** The picture storage this site may send pictures to, or "" for none. */
  uploadOrigin: string;
}) {
  const router = useRouter();
  const queries = useQueryClient();
  const { locationId = "", location, ready } = useScreenLocation();
  const timeZone = location?.timeZone ?? "UTC";
  const found = useListAdminAnnouncements(locationId, {
    query: { enabled: ready && locationId !== "" },
  });
  const all = found.data?.data;
  // The announcement as this page last knew it: loaded, then as saved.
  const [current, setCurrent] = useState<AnnouncementResponse>();
  const [form, setForm] = useState<AnnouncementForm | undefined>(
    announcementId ? undefined : emptyAnnouncement(),
  );
  const [saved, setSaved] = useState(form);
  const [errors, setErrors] = useState<AnnouncementErrors>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeProblem, setRemoveProblem] = useState<unknown>();
  // A picture chosen for an announcement that is not saved yet.
  const [waiting, setWaiting] = useState<{ file: File; url: string }>();
  const [noPicture, setNoPicture] = useState(false);
  const [pictureBusy, setPictureBusy] = useState(false);
  const [pictureTrouble, setPictureTrouble] = useState<string>();
  const picker = useRef<HTMLInputElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  const loaded = announcementId
    ? all?.find((one) => one.id === announcementId)
    : undefined;
  useEffect(() => {
    if (!loaded || current) return;
    setCurrent(loaded);
    const first = announcementFormOf(loaded, timeZone);
    setForm(first);
    setSaved(first);
  }, [loaded, current, timeZone]);

  const dirty =
    form !== undefined &&
    (JSON.stringify(form) !== JSON.stringify(saved) ||
      waiting !== undefined ||
      (noPicture && Boolean(current?.imageUrl)));
  useUnsavedChanges(dirty);

  const back = adminHref("/website", locationId);
  const isNew = !announcementId;
  const popup = form?.type !== "BAR";
  const pictureUrl = popup
    ? (waiting?.url ?? (noPicture ? undefined : current?.imageUrl))
    : undefined;

  // The preview frame is sent the announcement as it is typed.
  const previewText = JSON.stringify(
    form
      ? {
          type: form.type,
          title: form.title,
          body: form.body,
          promoCode: form.promoCode,
          imageUrl: pictureUrl,
          button: { label: form.buttonLabel, path: form.buttonPath },
        }
      : null,
  );
  const sendPreview = useRef(() => {});
  sendPreview.current = () =>
    frame.current?.contentWindow?.postMessage(
      { type: ANNOUNCEMENT_PREVIEW, announcement: JSON.parse(previewText) },
      window.location.origin,
    );
  useEffect(() => {
    const onReady = (event: MessageEvent) => {
      if (
        event.origin === window.location.origin &&
        event.data?.type === ANNOUNCEMENT_PREVIEW_READY
      )
        sendPreview.current();
    };
    window.addEventListener("message", onReady);
    return () => window.removeEventListener("message", onReady);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: sent again whenever what is shown changes
  useEffect(() => sendPreview.current(), [previewText]);

  const refresh = () =>
    queries.invalidateQueries({
      queryKey: getListAdminAnnouncementsQueryKey(locationId),
    });

  async function sendPictureTo(to: AnnouncementResponse, file: File) {
    setPictureBusy(true);
    setPictureTrouble(undefined);
    try {
      const shown = rememberTag(
        await sendPicture(file, {
          storage: uploadOrigin,
          sign: (request) =>
            signAnnouncementImageUpload(locationId, to.id ?? "", request),
          attach: (publicId) =>
            setAnnouncementImage(
              locationId,
              to.id ?? "",
              { publicId },
              tagFor(to.id),
            ),
        }),
      );
      setCurrent(shown);
      setWaiting(undefined);
      setNoPicture(false);
      return shown;
    } catch (error) {
      if (isEditConflict(error)) setConflict(true);
      setPictureTrouble(
        noPictureStorage(error)
          ? "Pictures are not available on this site yet. Everything else can be saved."
          : pictureProblem(error),
      );
      return undefined;
    } finally {
      setPictureBusy(false);
    }
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    setPictureTrouble(undefined);
    const refusal = await pictureRefusal(file);
    if (refusal) return setPictureTrouble(refusal);
    // A new announcement is saved first: an upload belongs to one.
    setWaiting({ file, url: URL.createObjectURL(file) });
    setNoPicture(false);
  }

  /** Nobody else changed it since this page read it. */
  async function unchangedSince(mine: AnnouncementResponse) {
    if (knownTag(mine.id)) return true;
    const now = (await listAdminAnnouncements(locationId)).data.find(
      (one) => one.id === mine.id,
    );
    return now !== undefined && sameAnnouncement(now, mine);
  }

  async function loadNewer() {
    const fresh = (await found.refetch()).data?.data.find(
      (one) => one.id === announcementId,
    );
    if (!fresh) return;
    setCurrent(fresh);
    setConflict(false);
  }

  async function save() {
    if (!form) return;
    const wrong = checkAnnouncement(form, timeZone);
    setErrors(wrong);
    setDone(undefined);
    setProblem(undefined);
    if (hasErrors(wrong)) return;
    setBusy(true);
    try {
      const request = announcementRequest(
        form,
        timeZone,
        popup && !noPicture ? current?.imageUrl : undefined,
      );
      let latest: AnnouncementResponse;
      if (current?.id) {
        if (!(await unchangedSince(current))) return setConflict(true);
        latest = rememberTag(
          await updateAnnouncement(locationId, current.id, request, {
            ...tagFor(current.id),
          }),
        );
      } else
        latest = rememberTag(await createAnnouncement(locationId, request));
      setCurrent(latest);
      setSaved(form);
      setNoPicture(false);
      const sent =
        waiting && popup ? await sendPictureTo(latest, waiting.file) : latest;
      await refresh();
      const words = form.published
        ? "Saved. Guests see it when its days and dates say so."
        : "Saved as a draft. Guests do not see it until you switch it on.";
      // A new one moves to its own address, unless its picture has
      // trouble to tell about first.
      if (isNew && sent)
        return router.replace(
          adminHref(`/website/announcements/${latest.id}`, locationId),
        );
      setDone(sent ? words : `${words} The picture was not added.`);
    } catch (error) {
      if (isEditConflict(error)) setConflict(true);
      else setProblem(announcementProblem(error));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!current?.id) return;
    setRemoveBusy(true);
    setRemoveProblem(undefined);
    try {
      await deleteAnnouncement(locationId, current.id, {
        ...tagFor(current.id),
      });
      await refresh();
      router.push(back);
    } catch (error) {
      setRemoveProblem(error);
    } finally {
      setRemoveBusy(false);
    }
  }

  const crumb = (
    <nav aria-label="Breadcrumb" className="text-sm">
      <Link href={back} className="underline underline-offset-[3px]">
        Website
      </Link>
      <span className="text-mut"> / {isNew ? "New message" : "Message"}</span>
    </nav>
  );
  const title = isNew ? "New message" : current?.title || "Message";

  if (ready && !locationId)
    return (
      <PageMain>
        {crumb}
        <PageHeader title={title} />
        <Notice tone="info" quiet title="Choose a location first">
          <p>
            A pop-up or a bar belongs to one location.{" "}
            <Link href={back} className={linkClass}>
              Go back to Website
            </Link>{" "}
            and start from its list.
          </p>
        </Notice>
      </PageMain>
    );
  if (!form)
    return (
      <PageMain>
        {crumb}
        <PageHeader title={title} />
        {found.isError ? (
          <ProblemNotice
            title="The announcement could not be loaded"
            error={found.error}
            onRetry={() => found.refetch()}
          />
        ) : all ? (
          <Notice tone="info" quiet title="This announcement is not there">
            <p>
              It may have been removed.{" "}
              <Link href={back} className={linkClass}>
                Go back to Website
              </Link>
            </p>
          </Notice>
        ) : (
          <p className="text-mut" aria-busy>
            Loading the announcement…
          </p>
        )}
      </PageMain>
    );

  const full = isNew && !current && (all?.length ?? 0) >= MOST_ANNOUNCEMENTS;
  const set = (changes: Partial<AnnouncementForm>) =>
    setForm({ ...form, ...changes });
  const kind = kinds.find((one) => one.value === form.type);

  return (
    <PageMain>
      {crumb}
      <PageHeader
        title={title}
        sub={location ? `Shown at ${location.name}` : undefined}
      >
        <Chip tone={form.published ? "ok" : "plain"}>
          {form.published ? "On" : "Draft"}
        </Chip>
      </PageHeader>
      {full ? (
        <Notice tone="warn" title="This location is full">
          <p>
            A location holds at most {MOST_ANNOUNCEMENTS} announcements. Remove
            one you no longer need before adding another.
          </p>
        </Notice>
      ) : null}
      {conflict ? <EditConflict onLoadNewer={loadNewer} /> : null}
      {done ? (
        <Notice tone="ok" title={done}>
          {null}
        </Notice>
      ) : null}
      {problem ? (
        <Notice title="The announcement was not saved">
          <p>{problem}</p>
        </Notice>
      ) : null}

      <div className="flex flex-wrap items-start gap-[clamp(10px,1.4vw,16px)]">
        <form
          noValidate
          className="grid min-w-0 flex-[3_1_420px] gap-[clamp(10px,1.4vw,16px)]"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <Card className="grid gap-4 p-4">
            <Pick
              label="Type"
              options={kinds}
              value={form.type}
              onChange={(type) => setForm(withType(form, type))}
            />
            <p className="text-mut -mt-2 text-[13px]">{kind?.hint}</p>
            <Field label="Title" error={errors.title}>
              {(props) => (
                <Input
                  {...props}
                  required
                  maxLength={100}
                  value={form.title}
                  onChange={(event) => set({ title: event.target.value })}
                />
              )}
            </Field>
            <Field label="Words" error={errors.body}>
              {(props) => (
                <Textarea
                  {...props}
                  required
                  rows={3}
                  maxLength={1000}
                  value={form.body}
                  onChange={(event) => set({ body: event.target.value })}
                />
              )}
            </Field>
            {popup ? (
              <div className="flex flex-wrap items-center gap-4">
                <span className="border-line bg-soft text-mut flex h-[72px] w-32 flex-none items-center justify-center overflow-hidden rounded-md border">
                  {pictureUrl ? (
                    // biome-ignore lint/performance/noImgElement: the picture's host is the backend's storage, which this app does not resize
                    <img
                      src={pictureUrl}
                      alt="Chosen for the announcement"
                      className="size-full object-cover"
                    />
                  ) : (
                    <ImageIcon aria-hidden="true" className="size-7" />
                  )}
                </span>
                <div className="grid min-w-0 gap-1">
                  <p className="text-[13px] font-bold">Picture</p>
                  <p className="text-mut text-[13px]">
                    {waiting
                      ? "Sent when the announcement is saved."
                      : "Optional. JPG, PNG or WebP, up to 10 MB. Shown wide, above the title."}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={picker}
                      type="file"
                      accept={pictureAccept}
                      className="sr-only"
                      aria-label="Picture file"
                      tabIndex={-1}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        void pick(file);
                      }}
                    />
                    <Button
                      small
                      busy={pictureBusy}
                      onClick={() => picker.current?.click()}
                    >
                      {pictureUrl ? "Replace picture" : "Choose a picture"}
                    </Button>
                    {pictureUrl ? (
                      <Button
                        small
                        variant="ghost"
                        onClick={() => {
                          setWaiting(undefined);
                          setNoPicture(true);
                        }}
                      >
                        Remove picture
                      </Button>
                    ) : null}
                  </div>
                  {pictureTrouble ? (
                    <p
                      role="alert"
                      className="text-badtx text-[13px] font-semibold"
                    >
                      {pictureTrouble}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}
          </Card>

          <Card className="grid gap-4 p-4">
            <h2 className="text-[17px] font-bold">Button and code</h2>
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <Field
                label="Button words"
                hint="Optional. Such as “See the menu”."
                error={errors.buttonLabel}
              >
                {(props) => (
                  <Input
                    {...props}
                    maxLength={40}
                    value={form.buttonLabel}
                    onChange={(event) =>
                      set({ buttonLabel: event.target.value })
                    }
                  />
                )}
              </Field>
              <Field
                label="Button opens"
                hint="A page of your own site, such as /menu."
                error={errors.buttonPath}
              >
                {(props) => (
                  <Input
                    {...props}
                    maxLength={500}
                    placeholder="/menu"
                    spellCheck={false}
                    value={form.buttonPath}
                    onChange={(event) =>
                      set({ buttonPath: event.target.value })
                    }
                  />
                )}
              </Field>
            </div>
            {form.type === "OFFER" ? (
              <Field
                label="Promo code"
                hint="Optional. Guests see it in the pop-up and can copy it. Make the code itself under Rewards and promos."
                error={errors.promoCode}
                className="max-w-xs"
              >
                {(props) => (
                  <Input
                    {...props}
                    maxLength={50}
                    spellCheck={false}
                    autoCapitalize="characters"
                    value={form.promoCode}
                    onChange={(event) => set({ promoCode: event.target.value })}
                  />
                )}
              </Field>
            ) : (
              <p className="text-mut text-[13px]">
                Only an offer pop-up can show a promo code.
              </p>
            )}
          </Card>

          <Card className="grid gap-4 p-4">
            <h2 className="text-[17px] font-bold">Where and how often</h2>
            <div className="grid items-start gap-4 sm:grid-cols-3">
              <Field label="Shown on">
                {(props) => (
                  <Select
                    {...props}
                    value={form.placement}
                    onChange={(event) =>
                      set({
                        placement: event.target
                          .value as AnnouncementForm["placement"],
                      })
                    }
                  >
                    {placements.map((one) => (
                      <option key={one.value} value={one.value}>
                        {one.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="How often a guest sees it">
                {(props) => (
                  <Select
                    {...props}
                    value={form.frequency}
                    onChange={(event) =>
                      set({
                        frequency: event.target
                          .value as AnnouncementForm["frequency"],
                      })
                    }
                  >
                    {frequencies.map((one) => (
                      <option key={one.value} value={one.value}>
                        {one.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field
                label="Order"
                hint="0 to 1000. The higher number shows first."
                error={errors.priority}
              >
                {(props) => (
                  <Input
                    {...props}
                    inputMode="numeric"
                    maxLength={4}
                    value={form.priority}
                    onChange={(event) => set({ priority: event.target.value })}
                  />
                )}
              </Field>
            </div>
            <p className="text-mut -mt-2 text-[13px]">
              Nothing opens over checkout or payment, whatever is chosen here.
            </p>
          </Card>

          <Card className="grid gap-4 p-4">
            <h2 className="text-[17px] font-bold">When</h2>
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <fieldset className="m-0 grid min-w-0 gap-2 border-0 p-0">
                <legend className="mb-1.5 p-0 text-[13px] font-bold">
                  Starts
                </legend>
                <div className="flex flex-wrap gap-2">
                  <Field label="Start date" error={errors.startDate}>
                    {(props) => (
                      <Input
                        {...props}
                        type="date"
                        value={form.startDate}
                        onChange={(event) =>
                          set({ startDate: event.target.value })
                        }
                      />
                    )}
                  </Field>
                  <Field label="Start time">
                    {(props) => (
                      <Input
                        {...props}
                        type="time"
                        value={form.startTime}
                        onChange={(event) =>
                          set({ startTime: event.target.value })
                        }
                      />
                    )}
                  </Field>
                </div>
              </fieldset>
              <fieldset className="m-0 grid min-w-0 gap-2 border-0 p-0">
                <legend className="mb-1.5 p-0 text-[13px] font-bold">
                  Ends
                </legend>
                <div className="flex flex-wrap gap-2">
                  <Field label="End date" error={errors.endDate}>
                    {(props) => (
                      <Input
                        {...props}
                        type="date"
                        value={form.endDate}
                        onChange={(event) =>
                          set({ endDate: event.target.value })
                        }
                      />
                    )}
                  </Field>
                  <Field label="End time">
                    {(props) => (
                      <Input
                        {...props}
                        type="time"
                        value={form.endTime}
                        onChange={(event) =>
                          set({ endTime: event.target.value })
                        }
                      />
                    )}
                  </Field>
                </div>
              </fieldset>
            </div>
            <p className="text-mut -mt-2 text-[13px]">
              Leave the dates empty to show it from now on, with no end. Times
              are {location?.name ?? "the location"}’s own ({timeZone}).
            </p>
            <fieldset className="m-0 grid min-w-0 gap-1.5 border-0 p-0">
              <legend className="mb-1.5 p-0 text-[13px] font-bold">
                Days of the week
              </legend>
              <div className="flex flex-wrap gap-x-4">
                {days.map((day) => (
                  <Check
                    key={day.value}
                    label={day.label}
                    checked={form.daysOfWeek.includes(day.value)}
                    onChange={(event) =>
                      set({
                        daysOfWeek: event.target.checked
                          ? [...form.daysOfWeek, day.value]
                          : form.daysOfWeek.filter((one) => one !== day.value),
                      })
                    }
                  />
                ))}
              </div>
              <p className="text-mut text-[13px]">
                Tick none to show it every day.
              </p>
            </fieldset>
          </Card>

          <Card className="grid gap-3 p-4">
            <Check
              label="Show it on the site"
              checked={form.published}
              onChange={(event) => set({ published: event.target.checked })}
            />
            <p className="text-mut -mt-2 text-[13px]">
              Without the tick it is a draft: saved here, and no guest sees it.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="dark" busy={busy} disabled={full}>
                {form.published ? "Save and show" : "Save as a draft"}
              </Button>
              <Link href={back} className={linkClass}>
                Back to Website
              </Link>
            </div>
          </Card>
        </form>

        <aside
          aria-label="Preview"
          className="grid min-w-0 flex-[2_1_300px] gap-[clamp(10px,1.4vw,16px)]"
        >
          <Card className="p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-[17px] font-bold">How guests see it</h2>
              <Chip>On your site</Chip>
            </div>
            <iframe
              ref={frame}
              src="/preview/announcement"
              title="The announcement as guests see it"
              className={`border-line block w-full rounded-md border ${popup ? "h-[520px]" : "h-[96px]"}`}
              onLoad={() => sendPreview.current()}
            />
            <p className="text-mut mt-2 text-[13px]">
              This is a preview. Colours and type follow your site’s design, and
              its buttons do nothing here.
            </p>
          </Card>
          {current?.id ? (
            <Card className="p-4">
              <h2 className="text-[17px] font-bold">Remove it</h2>
              <p className="text-mut mb-3 text-sm">
                A removed announcement is gone for good. To hide it for now,
                take the tick off “Show it on the site” instead.
              </p>
              <Button variant="danger" onClick={() => setRemoving(true)}>
                Remove this announcement
              </Button>
            </Card>
          ) : null}
        </aside>
      </div>

      <ConfirmDialog
        open={removing}
        title={`Remove “${current?.title ?? "this announcement"}”?`}
        action="Remove announcement"
        busyAction="Removing…"
        busy={removeBusy}
        error={removeProblem}
        errorTitle="The announcement was not removed"
        onConfirm={() => void remove()}
        onClose={() => {
          setRemoving(false);
          setRemoveProblem(undefined);
        }}
      >
        Guests stop seeing it at once, and it cannot be brought back.
      </ConfirmDialog>
    </PageMain>
  );
}
