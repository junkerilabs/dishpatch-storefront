"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ImageIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { etagOf, ifMatch } from "@/api/etag";
import {
  getListAdminAnnouncementsQueryKey,
  updateAnnouncement,
  useListAdminAnnouncements,
} from "@/api/generated/endpoints/announcement-controller/announcement-controller";
import {
  setLogo,
  signLogoUpload,
  updateBranding,
  useGetBranding,
} from "@/api/generated/endpoints/branding-controller/branding-controller";
import { useGetLocationMenu } from "@/api/generated/endpoints/public-menu-controller/public-menu-controller";
import type {
  AnnouncementResponse,
  BrandingResponse,
} from "@/api/generated/model";
import { useSession } from "@/api/session";
import { Button, buttonClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { type Column, DataTable } from "@/components/admin/data-table";
import { EditConflict } from "@/components/admin/edit-conflict";
import { Field, Input, Select } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Switch } from "@/components/admin/switch";
import type { Palette } from "@/storefront/theme/schema";
import { adminHref, useMyLocations, useScreenLocation } from "../locations";
import { atLeast, worksHere } from "../permissions";
import { isEditConflict, problemText } from "../problems";
import {
  pictureAccept,
  pictureProblem,
  pictureRefusal,
  sendPicture,
} from "../uploads/picture";
import { useUnsavedChanges } from "../use-unsaved-changes";
import { rememberTag, tagFor } from "./announcement-version";
import { HomePage } from "./home-page";
import { DesignRequests, SetupList } from "./website-extras";
import {
  announcementProblem,
  type BrandErrors,
  type BrandForm,
  brandFormOf,
  brandRequest,
  buttonLook,
  checkBrand,
  hasErrors,
  kindLabel,
  MOST_ANNOUNCEMENTS,
  requestFrom,
  shownWords,
  standing,
  standingWords,
  typedColour,
  whenWords,
} from "./website-rules";

/**
 * What the restaurant's site says and shows that the restaurant itself
 * changes: its logo, colour and legal links, and each location's pop-ups and
 * announcement bar. How the site is laid out is not changed here.
 */
export function Website({
  palette,
  uploadOrigin,
}: {
  /** The colours of the site's design, to show a colour as the site will. */
  palette: Palette;
  /** The picture storage this site may send pictures to, or "" for none. */
  uploadOrigin: string;
}) {
  const session = useSession();
  const me = session.status === "signedIn" ? session.profile : undefined;
  const owner = atLeast(me, "OWNER");
  const screen = useScreenLocation();
  const { locations } = useMyLocations(me);
  // The business has one site: with every location in view, the first
  // location's menu and time stand in.
  const location = screen.location ?? locations[0];
  // The menu guests see, for the fields that name a dish and for the count
  // of dishes without a photo.
  const menu = useGetLocationMenu(location?.id ?? "", {
    query: { enabled: screen.ready && Boolean(location?.id), retry: false },
  });
  const shownDishes = menu.data?.data.categories?.flatMap(
    (category) => category.items ?? [],
  );
  const dishes = (shownDishes ?? []).flatMap((dish) =>
    dish.id ? [{ id: dish.id, name: dish.name ?? "A dish" }] : [],
  );
  return (
    <PageMain>
      <PageHeader
        title="Website"
        sub="What your site says and shows. Its layout, fonts and design are set for you."
      />
      <div className="grid items-start gap-[clamp(14px,1.8vw,20px)] lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <HomePage
          owner={owner}
          uploadOrigin={uploadOrigin}
          dishes={dishes}
          timeZone={location?.timeZone}
        />
        <div className="grid min-w-0 gap-[clamp(14px,1.8vw,20px)]">
          <SetupList
            owner={owner}
            locationId={location?.id}
            locationName={location?.name}
            dishesWithoutPhoto={
              shownDishes?.filter((dish) => !dish.imageUrl).length
            }
          />
          <Brand palette={palette} uploadOrigin={uploadOrigin} owner={owner} />
        </div>
      </div>
      {owner && worksHere(me) ? (
        <DesignRequests timeZone={location?.timeZone} />
      ) : null}
      <Announcements />
    </PageMain>
  );
}

function Brand({
  palette,
  uploadOrigin,
  owner,
}: {
  palette: Palette;
  uploadOrigin: string;
  owner: boolean;
}) {
  const found = useGetBranding();
  const [current, setCurrent] = useState<BrandingResponse>();
  const [tag, setTag] = useState<string>();
  const [form, setForm] = useState<BrandForm>();
  const [errors, setErrors] = useState<BrandErrors>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoProblem, setLogoProblem] = useState<string>();
  const picker = useRef<HTMLInputElement>(null);

  const take = (response: { data: BrandingResponse; headers: Headers }) => {
    setCurrent(response.data);
    setTag(etagOf(response));
    return response.data;
  };
  // The first answer fills the form; a later one does not undo typing.
  const loaded = found.data;
  useEffect(() => {
    if (!loaded) return;
    setCurrent(loaded.data);
    setTag(etagOf(loaded));
    setForm((before) => before ?? brandFormOf(loaded.data));
  }, [loaded]);

  const dirty =
    form !== undefined &&
    current !== undefined &&
    JSON.stringify(form) !== JSON.stringify(brandFormOf(current));
  useUnsavedChanges(dirty);

  async function loadNewer() {
    const fresh = await found.refetch();
    if (fresh.data) {
      take(fresh.data);
      setConflict(false);
    }
  }

  async function save() {
    if (!form || !current) return;
    const wrong = checkBrand(form);
    setErrors(wrong);
    setDone(undefined);
    setProblem(undefined);
    if (hasErrors(wrong)) return;
    setBusy(true);
    try {
      const saved = take(
        await updateBranding(brandRequest(form, current), ifMatch(tag)),
      );
      setForm(brandFormOf(saved));
      setDone("Saved. Your site shows it now.");
    } catch (error) {
      if (isEditConflict(error)) setConflict(true);
      else setProblem(problemText(error));
    } finally {
      setBusy(false);
    }
  }

  async function pickLogo(file: File | undefined) {
    if (!file) return;
    setLogoProblem(undefined);
    setDone(undefined);
    if (file.type === "image/svg+xml" || /\.svg$/i.test(file.name))
      return setLogoProblem(
        "An SVG logo is not taken. Save it as a PNG or WebP and upload that.",
      );
    const refusal = await pictureRefusal(file);
    if (refusal) return setLogoProblem(refusal);
    setLogoBusy(true);
    try {
      take(
        await sendPicture(file, {
          storage: uploadOrigin,
          sign: signLogoUpload,
          attach: (publicId) => setLogo({ publicId }, ifMatch(tag)),
        }),
      );
      setDone("The new logo is on your site.");
    } catch (error) {
      if (isEditConflict(error)) setConflict(true);
      setLogoProblem(pictureProblem(error));
    } finally {
      setLogoBusy(false);
    }
  }

  const colour = typedColour(form?.brandColor ?? "");
  const look = buttonLook(palette, colour);
  return (
    <Card aria-labelledby="site-brand">
      <CardHead id="site-brand" title="Brand" />
      {found.isError && !current ? (
        <div className="px-4 pb-4">
          <ProblemNotice
            title="The brand could not be loaded"
            error={found.error}
            onRetry={() => found.refetch()}
          />
        </div>
      ) : !form || !current ? (
        <p className="text-mut px-4 pb-4" aria-busy>
          Loading the brand…
        </p>
      ) : (
        <form
          noValidate
          className="grid gap-4 px-4 pb-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          {!owner ? (
            <Notice tone="info" quiet title="Only an owner changes the brand">
              <p>You can change the pop-ups and the announcement bar below.</p>
            </Notice>
          ) : null}
          {conflict ? <EditConflict onLoadNewer={loadNewer} /> : null}
          {done ? (
            <Notice tone="ok" title={done}>
              {null}
            </Notice>
          ) : null}
          {problem ? (
            <Notice title="The brand was not saved">
              <p>{problem}</p>
            </Notice>
          ) : null}

          <div className="flex flex-wrap items-center gap-4">
            <span className="border-line bg-soft text-mut flex size-[72px] flex-none items-center justify-center overflow-hidden rounded-md border">
              {current.logoUrl ? (
                // biome-ignore lint/performance/noImgElement: the logo's host is the backend's storage, which this app does not resize
                <img
                  src={current.logoUrl}
                  alt="Your logo"
                  className="size-full object-contain"
                />
              ) : (
                <ImageIcon aria-hidden="true" className="size-7" />
              )}
            </span>
            <div className="grid min-w-0 gap-1">
              <p className="font-bold">Logo</p>
              <p className="text-mut text-[13px]">
                {current.logoUrl ? "" : "No logo yet. "}JPG, PNG or WebP, up to
                10 MB. At least 400 pixels wide looks sharp.
              </p>
              {owner ? (
                <div>
                  <input
                    ref={picker}
                    type="file"
                    accept={pictureAccept}
                    className="sr-only"
                    aria-label="Logo file"
                    tabIndex={-1}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      void pickLogo(file);
                    }}
                  />
                  <Button
                    small
                    busy={logoBusy}
                    onClick={() => picker.current?.click()}
                  >
                    {current.logoUrl ? "Replace logo" : "Upload a logo"}
                  </Button>
                </div>
              ) : null}
              {logoProblem ? (
                <p
                  role="alert"
                  className="text-badtx text-[13px] font-semibold"
                >
                  {logoProblem}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid items-start gap-4">
            <Field
              label="Main colour"
              hint="The colour of buttons and links on your site. Leave it empty to use the design's own."
              error={errors.brandColor}
            >
              {(props) => (
                <div className="flex gap-2">
                  <input
                    type="color"
                    aria-label="Colour picker"
                    disabled={!owner}
                    value={colour ?? look.background.slice(0, 7)}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        brandColor: event.target.value.toUpperCase(),
                      })
                    }
                    className="border-line h-11 w-14 flex-none cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed"
                  />
                  <Input
                    {...props}
                    disabled={!owner}
                    value={form.brandColor}
                    placeholder="#B3261E"
                    maxLength={7}
                    autoCapitalize="characters"
                    spellCheck={false}
                    onChange={(event) =>
                      setForm({ ...form, brandColor: event.target.value })
                    }
                  />
                </div>
              )}
            </Field>
            <section
              aria-label="The colour on a button"
              className="grid gap-1.5"
            >
              <p className="text-[13px] font-bold">On a button</p>
              <div>
                <span
                  className="inline-flex min-h-11 items-center rounded-md px-5 text-[15px] font-bold"
                  style={{ background: look.background, color: look.text }}
                >
                  Order now
                </span>
              </div>
              <p className="text-mut text-[13px]">
                Contrast {look.ratio} to 1:{" "}
                {look.readable
                  ? "the button’s words are easy to read."
                  : "the button’s words are hard to read. Choose a darker or a lighter colour."}
              </p>
              {look.shownAs ? (
                <p className="text-warntx text-[13px] font-semibold">
                  {colour} is too faint next to your site’s background, so the
                  site shows it as {look.shownAs}.
                </p>
              ) : null}
            </section>
            <Field
              label="Terms page"
              hint="The full address of your terms, shown in the site’s footer. Optional."
              error={errors.termsUrl}
            >
              {(props) => (
                <Input
                  {...props}
                  type="url"
                  inputMode="url"
                  disabled={!owner}
                  value={form.termsUrl}
                  placeholder="https://"
                  onChange={(event) =>
                    setForm({ ...form, termsUrl: event.target.value })
                  }
                />
              )}
            </Field>
            <Field
              label="Privacy page"
              hint="The full address of your privacy notice. Optional."
              error={errors.privacyUrl}
            >
              {(props) => (
                <Input
                  {...props}
                  type="url"
                  inputMode="url"
                  disabled={!owner}
                  value={form.privacyUrl}
                  placeholder="https://"
                  onChange={(event) =>
                    setForm({ ...form, privacyUrl: event.target.value })
                  }
                />
              )}
            </Field>
          </div>
          {owner ? (
            <div>
              <Button type="submit" variant="dark" busy={busy}>
                Save brand
              </Button>
            </div>
          ) : null}
        </form>
      )}
    </Card>
  );
}

function Announcements() {
  const session = useSession();
  const me = session.status === "signedIn" ? session.profile : undefined;
  const screen = useScreenLocation();
  const { locations } = useMyLocations(me);
  // With every location in view, the list is still one location's.
  const [picked, setPicked] = useState<string>();
  const location = screen.all
    ? (locations.find((one) => one.id === picked) ?? locations[0])
    : screen.location;
  const locationId = location?.id ?? "";
  const timeZone = location?.timeZone ?? "UTC";
  const found = useListAdminAnnouncements(locationId, {
    query: { enabled: screen.ready && locationId !== "" },
  });
  const queries = useQueryClient();
  const rows = found.data?.data;
  const [switching, setSwitching] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const full = (rows?.length ?? 0) >= MOST_ANNOUNCEMENTS;
  const now = new Date();

  async function switchOn(one: AnnouncementResponse, published: boolean) {
    if (!one.id || switching) return;
    setSwitching(one.id);
    setProblem(undefined);
    try {
      rememberTag(
        await updateAnnouncement(
          locationId,
          one.id,
          requestFrom(one, published),
          tagFor(one.id),
        ),
      );
    } catch (error) {
      setProblem(announcementProblem(error));
    } finally {
      await queries.invalidateQueries({
        queryKey: getListAdminAnnouncementsQueryKey(locationId),
      });
      setSwitching(undefined);
    }
  }

  const columns: Column<AnnouncementResponse>[] = [
    {
      id: "title",
      header: "Message",
      cell: (one) => (
        <Link
          href={adminHref(`/website/announcements/${one.id}`, locationId)}
          className="font-bold underline underline-offset-[3px]"
        >
          {one.title || "No title"}
        </Link>
      ),
    },
    {
      id: "type",
      header: "Type",
      cell: (one) => (
        <Chip
          tone={
            one.type === "OFFER"
              ? "acc"
              : one.type === "ALERT"
                ? "warn"
                : "plain"
          }
        >
          {kindLabel(one.type)}
        </Chip>
      ),
    },
    { id: "shown", header: "Shown", cell: (one) => shownWords(one) },
    {
      id: "when",
      header: "When",
      cell: (one) => {
        const state = standing(one, now);
        return (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {whenWords(one, timeZone)}
            {state === "on" ? null : (
              <Chip tone={standingWords[state].tone}>
                {standingWords[state].label}
              </Chip>
            )}
          </span>
        );
      },
    },
    {
      id: "on",
      header: "On",
      cell: (one) => (
        <Switch
          label={`Show “${one.title ?? "this announcement"}” on the site`}
          checked={one.published === true}
          disabled={switching !== undefined}
          onClick={() => void switchOn(one, !one.published)}
        />
      ),
    },
  ];

  return (
    <Card aria-labelledby="site-announcements" className="min-w-0">
      <CardHead
        id="site-announcements"
        title="Pop-ups and the announcement bar"
        sub={`For offers, closures and news${location ? ` at ${location.name}` : ""}. One pop-up shows at a time.`}
      >
        {locationId && !full ? (
          <Link
            href={adminHref("/website/announcements/new", locationId)}
            className={buttonClass("dark", true)}
          >
            New message
          </Link>
        ) : null}
      </CardHead>
      <div className="grid gap-3 px-4 pb-4">
        {screen.all && locations.length > 1 ? (
          <Field label="Location" className="max-w-xs">
            {(props) => (
              <Select
                {...props}
                value={locationId}
                onChange={(event) => setPicked(event.target.value)}
              >
                {locations.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}
        {problem ? (
          <Notice title="The announcement was not changed">
            <p>{problem}</p>
          </Notice>
        ) : null}
        {full ? (
          <Notice
            tone="warn"
            title={`${MOST_ANNOUNCEMENTS} of ${MOST_ANNOUNCEMENTS}: this location is full`}
          >
            <p>
              A location holds at most {MOST_ANNOUNCEMENTS} announcements.
              Remove one you no longer need to add another.
            </p>
          </Notice>
        ) : rows ? (
          <p className="text-mut text-[13px]">
            {rows.length} of {MOST_ANNOUNCEMENTS} announcements used.
          </p>
        ) : null}
      </div>
      <DataTable
        label="Announcements"
        columns={columns}
        rows={locationId ? rows : []}
        rowKey={(one, index) => one.id ?? String(index)}
        loading={found.isPending && locationId !== ""}
        error={found.isError ? found.error : undefined}
        onRetry={() => found.refetch()}
        empty="No announcements yet. A new message can be an offer, an alert or a bar across the top."
      />
    </Card>
  );
}
