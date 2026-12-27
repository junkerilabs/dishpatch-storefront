import type {
  AnnouncementRequest,
  AnnouncementResponse,
  BrandingRequest,
  BrandingResponse,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { formatDate } from "@/lib/format";
import { sitePath } from "@/storefront/announce/announce-rules";
import {
  contrast,
  minimumContrast,
  withBrandColour,
} from "@/storefront/theme/contrast";
import type { Palette } from "@/storefront/theme/schema";
import { problemText } from "../problems";
import { clockIn, momentOf } from "../promos/promo-rules";

// ── Brand ──────────────────────────────────────────────────────────────

export type BrandForm = {
  brandColor: string;
  termsUrl: string;
  privacyUrl: string;
};
export type BrandErrors = Partial<Record<keyof BrandForm, string>>;

export const brandFormOf = (branding: BrandingResponse): BrandForm => ({
  brandColor: branding.brandColor ?? "",
  termsUrl: branding.termsUrl ?? "",
  privacyUrl: branding.privacyUrl ?? "",
});

const colourShape = /^#[0-9a-f]{6}$/i;
/** A colour as typed, with its # and in capitals, when it is one. */
export function typedColour(text: string) {
  const colour = text.trim().startsWith("#") ? text.trim() : `#${text.trim()}`;
  return colourShape.test(colour) ? colour.toUpperCase() : undefined;
}

const linkShape = /^https:\/\/\S+$/;
const linkError = (text: string) =>
  text.trim() === "" ||
  (linkShape.test(text.trim()) && text.trim().length <= 2048)
    ? undefined
    : "Use a full address that starts with https://";

export function checkBrand(form: BrandForm): BrandErrors {
  return {
    ...(form.brandColor.trim() === "" || typedColour(form.brandColor)
      ? {}
      : {
          brandColor:
            "Use a colour like #B3261E: a # and six letters or numbers.",
        }),
    ...(linkError(form.termsUrl) ? { termsUrl: linkError(form.termsUrl) } : {}),
    ...(linkError(form.privacyUrl)
      ? { privacyUrl: linkError(form.privacyUrl) }
      : {}),
  };
}

/** What is sent: the whole brand, with the logo as it is. */
export function brandRequest(
  form: BrandForm,
  current: BrandingResponse,
): BrandingRequest {
  return {
    brandColor: typedColour(form.brandColor),
    logoUrl: current.logoUrl || undefined,
    termsUrl: form.termsUrl.trim() || undefined,
    privacyUrl: form.privacyUrl.trim() || undefined,
  };
}

/**
 * How a colour will look on the site's buttons, by the same rule the site
 * uses: a colour too faint to read is shown a little darker, and the button's
 * text is the one that reads best on it.
 */
export function buttonLook(palette: Palette, colour: string | undefined) {
  const { palette: fitted, adjustments } = withBrandColour(palette, colour);
  const ratio = contrast(fitted.on, fitted.pri);
  return {
    background: fitted.pri,
    text: fitted.on,
    /** "7.2" */
    ratio: (Math.floor(ratio * 10) / 10).toFixed(1),
    readable: ratio >= minimumContrast,
    /** The colour the site shows instead, when it had to change it. */
    shownAs: adjustments.find((one) => one.role === "pri")?.to,
  };
}

// ── Announcements ──────────────────────────────────────────────────────

export const MOST_ANNOUNCEMENTS = 20;
export type Kind = NonNullable<AnnouncementRequest["type"]>;
export type Placement = NonNullable<AnnouncementRequest["placement"]>;
export type Frequency = NonNullable<AnnouncementRequest["frequency"]>;
export type Day = NonNullable<AnnouncementRequest["daysOfWeek"]>[number];

export const kinds: readonly { value: Kind; label: string; hint: string }[] = [
  {
    value: "OFFER",
    label: "Offer pop-up",
    hint: "A pop-up with something to buy. It can carry a promo code.",
  },
  {
    value: "ALERT",
    label: "Alert pop-up",
    hint: "A pop-up with something guests must know, such as closing early.",
  },
  {
    value: "BAR",
    label: "Announcement bar",
    hint: "A line across the top of the page, above the header.",
  },
];
export const kindLabel = (kind: string | undefined) =>
  kinds.find((one) => one.value === kind)?.label ?? "Announcement";

export const placements: readonly { value: Placement; label: string }[] = [
  { value: "EVERY_PAGE", label: "Every page" },
  { value: "HOME_PAGE", label: "Home page" },
  { value: "MENU_PAGE", label: "Menu page" },
];
export const frequencies: readonly { value: Frequency; label: string }[] = [
  { value: "ALWAYS", label: "Always" },
  { value: "ONCE_PER_VISIT", label: "Once per visit" },
  { value: "ONCE_PER_DAY", label: "Once per day" },
  { value: "ONCE", label: "Once" },
];
export const days: readonly { value: Day; label: string; short: string }[] = [
  { value: "MONDAY", label: "Monday", short: "Mon" },
  { value: "TUESDAY", label: "Tuesday", short: "Tue" },
  { value: "WEDNESDAY", label: "Wednesday", short: "Wed" },
  { value: "THURSDAY", label: "Thursday", short: "Thu" },
  { value: "FRIDAY", label: "Friday", short: "Fri" },
  { value: "SATURDAY", label: "Saturday", short: "Sat" },
  { value: "SUNDAY", label: "Sunday", short: "Sun" },
];

/** What the backend uses for a type when nothing is chosen. */
export const typeDefaults: Record<
  Kind,
  { placement: Placement; frequency: Frequency }
> = {
  OFFER: { placement: "HOME_PAGE", frequency: "ONCE_PER_VISIT" },
  ALERT: { placement: "EVERY_PAGE", frequency: "ONCE_PER_VISIT" },
  BAR: { placement: "EVERY_PAGE", frequency: "ALWAYS" },
};

export type AnnouncementForm = {
  type: Kind;
  title: string;
  body: string;
  placement: Placement;
  frequency: Frequency;
  /** "0" to "1000": the higher shows first. */
  priority: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  daysOfWeek: Day[];
  promoCode: string;
  buttonLabel: string;
  buttonPath: string;
  published: boolean;
};
export type AnnouncementErrors = Partial<
  Record<keyof AnnouncementForm, string>
>;

export function emptyAnnouncement(type: Kind = "OFFER"): AnnouncementForm {
  return {
    type,
    title: "",
    body: "",
    ...typeDefaults[type],
    priority: "0",
    startDate: "",
    startTime: "",
    endDate: "",
    endTime: "",
    daysOfWeek: [],
    promoCode: "",
    buttonLabel: "",
    buttonPath: "",
    // A new one is a draft until the person says otherwise.
    published: false,
  };
}

/** Another type: its usual place and frequency, and no code unless an offer. */
export function withType(form: AnnouncementForm, type: Kind): AnnouncementForm {
  return {
    ...form,
    type,
    ...typeDefaults[type],
    promoCode: type === "OFFER" ? form.promoCode : "",
  };
}

export function announcementFormOf(
  one: AnnouncementResponse,
  timeZone: string,
): AnnouncementForm {
  const type = one.type ?? "ALERT";
  const start = one.startsAt
    ? clockIn(new Date(one.startsAt), timeZone)
    : undefined;
  const end = one.endsAt ? clockIn(new Date(one.endsAt), timeZone) : undefined;
  return {
    type,
    title: one.title ?? "",
    body: one.body ?? "",
    placement: one.placement ?? typeDefaults[type].placement,
    frequency: one.frequency ?? typeDefaults[type].frequency,
    priority: String(one.priority ?? 0),
    startDate: start?.date ?? "",
    startTime: start?.time ?? "",
    endDate: end?.date ?? "",
    endTime: end?.time ?? "",
    daysOfWeek: one.daysOfWeek ?? [],
    promoCode: one.promoCode ?? "",
    buttonLabel: one.button?.label ?? "",
    buttonPath: one.button?.path ?? "",
    published: one.published ?? false,
  };
}

/** A path on this same site: "/menu", never another site's address. */
export const sitePathShape = /^\/(?![/\\])[^\s\\]*$/;

/** The moment a date and an optional time name; the day's start or end without a time. */
function moment(
  date: string,
  time: string,
  edge: "start" | "end",
  timeZone: string,
) {
  if (!date) return undefined;
  return momentOf(
    date,
    time || (edge === "start" ? "00:00" : "23:59"),
    timeZone,
  );
}

export function checkAnnouncement(
  form: AnnouncementForm,
  timeZone: string,
): AnnouncementErrors {
  const errors: AnnouncementErrors = {};
  const title = form.title.trim();
  if (!title) errors.title = "Give it a title.";
  else if (title.length > 100)
    errors.title = "Keep the title to 100 characters.";
  const body = form.body.trim();
  if (!body) errors.body = "Write what it says.";
  else if (body.length > 1000)
    errors.body = "Keep the words to 1,000 characters.";
  if (!/^\d{1,4}$/.test(form.priority.trim()) || Number(form.priority) > 1000)
    errors.priority = "Use a whole number from 0 to 1000.";
  if (form.startTime && !form.startDate)
    errors.startDate = "Choose the day it starts, or clear the time.";
  if (form.endTime && !form.endDate)
    errors.endDate = "Choose the day it ends, or clear the time.";
  const start = moment(form.startDate, form.startTime, "start", timeZone);
  const end = moment(form.endDate, form.endTime, "end", timeZone);
  if (form.startDate && !start) errors.startDate = "This is not a date.";
  if (form.endDate && !end) errors.endDate = "This is not a date.";
  if (start && end && end <= start)
    errors.endDate = "It has to end after it starts.";
  const code = form.promoCode.trim();
  if (code && form.type !== "OFFER")
    errors.promoCode = "Only an offer can have a promo code.";
  else if (code && (/\s/.test(code) || code.length > 50))
    errors.promoCode = "A code has no spaces and at most 50 characters.";
  const label = form.buttonLabel.trim();
  const path = form.buttonPath.trim();
  if (label.length > 40)
    errors.buttonLabel = "Keep the button to 40 characters.";
  else if (path && !label) errors.buttonLabel = "Say what the button reads.";
  if (label && !path)
    errors.buttonPath = "Say which page the button opens, such as /menu.";
  else if (
    path &&
    // The backend's shape, and the storefront's own rule for what it opens.
    (!sitePathShape.test(path) || !sitePath(path) || path.length > 500)
  )
    errors.buttonPath =
      "Use a page of your own site, starting with a slash, such as /menu.";
  return errors;
}

export const hasErrors = (errors: object) => Object.keys(errors).length > 0;

/** What is sent. The picture is not part of it: it is kept as it is. */
export function announcementRequest(
  form: AnnouncementForm,
  timeZone: string,
  imageUrl: string | undefined,
): AnnouncementRequest {
  const label = form.buttonLabel.trim();
  const path = form.buttonPath.trim();
  return {
    type: form.type,
    title: form.title.trim(),
    body: form.body.trim(),
    placement: form.placement,
    frequency: form.frequency,
    priority: Number(form.priority),
    startsAt: moment(
      form.startDate,
      form.startTime,
      "start",
      timeZone,
    )?.toISOString(),
    endsAt: moment(form.endDate, form.endTime, "end", timeZone)?.toISOString(),
    daysOfWeek: days
      .map((day) => day.value)
      .filter((day) => form.daysOfWeek.includes(day)),
    promoCode:
      form.type === "OFFER" ? form.promoCode.trim() || undefined : undefined,
    button: label && path ? { label, path } : undefined,
    imageUrl: imageUrl || undefined,
    published: form.published,
  };
}

/** "Once per visit, home page" */
export function shownWords(one: AnnouncementResponse) {
  const type = one.type ?? "ALERT";
  const frequency =
    frequencies.find(
      (each) => each.value === (one.frequency ?? typeDefaults[type].frequency),
    )?.label ?? "";
  const placement =
    placements.find(
      (each) => each.value === (one.placement ?? typeDefaults[type].placement),
    )?.label ?? "";
  return [frequency, placement.toLowerCase()].filter(Boolean).join(", ");
}

const dayOnly: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };

/** "Every Monday", "Dec 23 to Dec 24", "Always" */
export function whenWords(one: AnnouncementResponse, timeZone: string) {
  const chosen = days.filter((day) => one.daysOfWeek?.includes(day.value));
  const onDays =
    chosen.length === 0 || chosen.length === 7
      ? ""
      : chosen.length === 1
        ? `Every ${chosen[0].label}`
        : chosen.map((day) => day.short).join(", ");
  const from = formatDate(one.startsAt, timeZone, dayOnly);
  const to = formatDate(one.endsAt, timeZone, dayOnly);
  const dates =
    from && to
      ? from === to
        ? from
        : `${from} to ${to}`
      : from
        ? `From ${from}`
        : to
          ? `Until ${to}`
          : "";
  return [onDays, dates].filter(Boolean).join(" · ") || "Always";
}

export type Standing = "draft" | "soon" | "ended" | "on";
/** Where an announcement stands now. Days of the week are not counted. */
export function standing(one: AnnouncementResponse, now: Date): Standing {
  if (!one.published) return "draft";
  if (one.endsAt && new Date(one.endsAt) <= now) return "ended";
  if (one.startsAt && new Date(one.startsAt) > now) return "soon";
  return "on";
}
export const standingWords: Record<
  Standing,
  { label: string; tone: "plain" | "ok" | "info" | "warn" }
> = {
  draft: { label: "Draft", tone: "plain" },
  soon: { label: "Not started", tone: "info" },
  ended: { label: "Ended", tone: "warn" },
  on: { label: "Showing", tone: "ok" },
};

/** Whether two reads of an announcement are the same announcement, unchanged. */
export const sameAnnouncement = (
  a: AnnouncementResponse,
  b: AnnouncementResponse,
) => {
  const tidy = (one: AnnouncementResponse) =>
    JSON.stringify(Object.entries(one).sort(([x], [y]) => x.localeCompare(y)));
  return tidy(a) === tidy(b);
};

export function announcementProblem(error: unknown): string {
  if (error instanceof ApiProblem) {
    if (error.code === "ANNOUNCEMENT_LIMIT_REACHED" || error.status === 409)
      return `This location already has ${MOST_ANNOUNCEMENTS} announcements, which is the most it can hold. Remove one you no longer need first.`;
    if (error.status === 404)
      return "This announcement is no longer there. Someone may have removed it.";
  }
  return problemText(error);
}

/** An announcement as it is, to send back with one thing changed. */
export function requestFrom(
  one: AnnouncementResponse,
  published: boolean,
): AnnouncementRequest {
  return {
    type: one.type,
    title: one.title ?? "",
    body: one.body ?? "",
    placement: one.placement,
    frequency: one.frequency,
    priority: one.priority,
    startsAt: one.startsAt,
    endsAt: one.endsAt,
    daysOfWeek: one.daysOfWeek,
    promoCode: one.promoCode,
    button:
      one.button?.label && one.button.path
        ? { label: one.button.label, path: one.button.path }
        : undefined,
    imageUrl: one.imageUrl,
    published,
  };
}
