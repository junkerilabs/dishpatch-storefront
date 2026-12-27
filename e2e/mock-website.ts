// The Website screen's part of the stand-in backend (DS-69): the brand, and
// each location's pop-ups and announcement bar. It follows the backend's
// controllers: managers read the brand and change announcements, only an
// owner changes the brand, and a location holds at most 20 announcements.
import type { Call } from "./mock-settings";

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${`${n}`.padStart(12, "0")}`;
const downtown = uuid(9);

type Upload = { type: string; arrived: boolean };
/** What the picture storage of the stand-in backend knows. */
export type Pictures = {
  available: () => boolean;
  uploads: () => Map<string, Upload>;
};

type Announcement = {
  id: string;
  locationId: string;
  version: number;
  /** As written here, not yet changed by a test: guests are not shown it. */
  seed: boolean;
  [field: string]: unknown;
};

const day = 24 * 60 * 60 * 1000;
const at = (days: number) => new Date(Date.now() + days * day).toISOString();
const seeds = (): Announcement[] => [
  {
    id: uuid(8101),
    locationId: downtown,
    version: 0,
    seed: true,
    type: "OFFER",
    title: "Momo Monday: two plates for $18",
    body: "Every Monday, all day. Use the code at checkout.",
    placement: "HOME_PAGE",
    frequency: "ONCE_PER_VISIT",
    priority: 10,
    daysOfWeek: ["MONDAY"],
    promoCode: "MOMO18",
    button: { label: "See the menu", path: "/menu" },
    published: true,
  },
  {
    id: uuid(8102),
    locationId: downtown,
    version: 0,
    seed: true,
    type: "ALERT",
    title: "Closing early on December 24",
    body: "The kitchen closes at 4 PM. Last orders at 3:30 PM.",
    placement: "EVERY_PAGE",
    frequency: "ONCE_PER_VISIT",
    priority: 5,
    daysOfWeek: [],
    startsAt: "2026-12-23T06:00:00Z",
    endsAt: "2026-12-25T05:59:00Z",
    published: true,
  },
  {
    id: uuid(8103),
    locationId: downtown,
    version: 0,
    seed: true,
    type: "BAR",
    title: "Free delivery this weekend over $25",
    body: "Saturday and Sunday.",
    placement: "EVERY_PAGE",
    frequency: "ALWAYS",
    priority: 0,
    daysOfWeek: [],
    startsAt: at(3),
    endsAt: at(5),
    published: false,
  },
];

let rows = seeds();
let next = 0;
let brand = {
  version: 0,
  brandColor: "#C2380F" as string | undefined,
  logoUrl: undefined as string | undefined,
  termsUrl: undefined as string | undefined,
  privacyUrl: "https://namche.example/privacy" as string | undefined,
};
const firstBrand = { ...brand };

// The home page (DS-70): the demo restaurant's draft beside what is
// published, and the design changes its owner asked for.
type Content = { top?: object; sections?: object[] };
type Published = { look: object; content: Content; publishedAt?: string };
/** The published design, which the rest of the stand-in backend serves. */
export type Designs = {
  get: () => Published;
  set: (design: Published) => void;
};
type Request = {
  id: string;
  note: string;
  status: "OPEN" | "DONE";
  sentAt: string;
  sentBy: string;
  doneAt?: string;
};
const firstRequests = (): Request[] => [
  {
    id: uuid(8401),
    note: "Please make the header a little darker.",
    status: "DONE",
    sentAt: "2026-11-28T16:00:00Z",
    sentBy: "Demo Owner",
    doneAt: "2026-12-02T15:00:00Z",
  },
];
let site: {
  version: number;
  draft?: Content;
  lastChange: { at: string; byOperator: boolean; name?: string };
  previews: string[];
};
let requests: Request[];
const freshSite = () => {
  site = {
    version: 0,
    lastChange: { at: "2026-12-02T15:00:00Z", byOperator: true },
    previews: [],
  };
  requests = firstRequests();
};
freshSite();

/** The operator changed the look: the version every owner read is old now. */
export function lookChanged() {
  site.version += 1;
  site.lastChange = { at: new Date().toISOString(), byOperator: true };
}
/** The draft behind a preview link this stand-in made, if it made it. */
export function previewOf(token: string, designs: Designs) {
  if (!site.previews.includes(token)) return undefined;
  const { look, content } = designs.get();
  return { look, content: site.draft ?? content };
}

/** Each browser test starts from the same brand and announcements. */
export function resetWebsite() {
  rows = seeds();
  next = 0;
  brand = { ...firstBrand };
  freshSite();
}
/** A test fills a location up to the most it holds. */
export function fillAnnouncements(locationId: string) {
  while (rows.filter((one) => one.locationId === locationId).length < 20) {
    next += 1;
    rows.push({
      id: uuid(8200 + next),
      locationId,
      version: 0,
      seed: true,
      type: "BAR",
      title: `Note ${next}`,
      body: "A filler.",
      placement: "EVERY_PAGE",
      frequency: "ALWAYS",
      priority: 0,
      daysOfWeek: [],
      published: false,
    });
  }
}

const shown = ({ locationId, version, seed, ...rest }: Announcement) => rest;
const tag = (version: number) => ({ ETag: `"${version}"` });

/** What guests are shown at a location now: published, started, not ended. */
export function publicAnnouncements(locationId: string) {
  const now = Date.now();
  return rows
    .filter(
      (one) =>
        !one.seed &&
        one.locationId === locationId &&
        one.published === true &&
        (!one.startsAt || Date.parse(String(one.startsAt)) <= now) &&
        (!one.endsAt || Date.parse(String(one.endsAt)) > now),
    )
    .sort((a, b) => Number(b.priority ?? 0) - Number(a.priority ?? 0))
    .map(shown);
}

/** Answers a Website call. False when the call is not one of these. */
export function websiteRoutes(
  call: Call,
  pictures: Pictures,
  designs: Designs,
): boolean {
  const { route, role, send } = call;
  const refuse = (status: number, code: string) => {
    call.refuse(status, code);
    return true;
  };
  const answer = (status: number, body?: object, headers?: object) => {
    send(status, body, headers);
    return true;
  };
  const manager = role === "OWNER" || role === "MANAGER";
  const sent = () => JSON.parse(call.body || "{}");
  /** 428 without If-Match, 412 when it names another version. */
  const stale = (version: number) => {
    const match = call.header("if-match");
    if (!match) return refuse(428, "PRECONDITION_REQUIRED");
    if (match !== "*" && match !== `"${version}"`)
      return refuse(412, "PRECONDITION_FAILED");
    return false;
  };
  const ticket = () => {
    const { contentType, bytes } = sent();
    if (!pictures.available()) return refuse(503, "MEDIA_NOT_CONFIGURED");
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(contentType) ||
      bytes > 10 * 1024 * 1024
    )
      return refuse(422, "INVALID_IMAGE");
    next += 1;
    const name = `site-upload-${next}`;
    pictures.uploads().set(name, { type: contentType, arrived: false });
    return answer(200, {
      uploadUrl: `http://localhost:4010/test/uploads/${name}`,
      publicId: name,
      contentType,
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    });
  };
  const arrived = (publicId: string) =>
    pictures.uploads().get(publicId)?.arrived === true;

  if (route === "GET /admin/branding") {
    if (!manager) return refuse(403, "FORBIDDEN");
    const { version, ...body } = brand;
    return answer(200, body, tag(version));
  }
  if (
    route === "PUT /admin/branding" ||
    route === "PUT /admin/branding/logo" ||
    route === "POST /admin/branding/logo-uploads"
  ) {
    if (role !== "OWNER") return refuse(403, "FORBIDDEN");
    if (route.endsWith("logo-uploads")) return ticket();
    if (stale(brand.version)) return true;
    const body = sent();
    if (route.endsWith("/logo")) {
      if (!arrived(body.publicId)) return refuse(422, "IMAGE_NOT_FOUND");
      brand.logoUrl = `https://photos.test/${body.publicId}.png`;
    } else {
      if (body.brandColor && !/^#[0-9a-fA-F]{6}$/.test(body.brandColor))
        return refuse(400, "VALIDATION_FAILED");
      brand = { ...brand, ...body, logoUrl: body.logoUrl };
      for (const key of ["brandColor", "termsUrl", "privacyUrl"] as const)
        brand[key] = body[key];
    }
    brand.version += 1;
    const { version, ...shownBrand } = brand;
    return answer(200, shownBrand, tag(version));
  }

  if (
    route.endsWith("/admin/site-design") ||
    route.includes("/admin/site-design/")
  ) {
    if (!manager) return refuse(403, "FORBIDDEN");
    const live = designs.get();
    const managed = () => ({
      look: live.look,
      draft: site.draft ?? designs.get().content,
      published: designs.get().content,
      publishedAt: designs.get().publishedAt,
      unpublishedChanges:
        site.draft !== undefined &&
        JSON.stringify(site.draft) !== JSON.stringify(designs.get().content),
      lastChange: site.lastChange,
    });
    if (route === "GET /admin/site-design")
      return answer(200, managed(), tag(site.version));
    if (route === "POST /admin/site-design/preview-links") {
      next += 1;
      const token = `site-preview-token-${next}`;
      site.previews.push(token);
      return answer(201, {
        token,
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      });
    }
    if (role !== "OWNER") return refuse(403, "FORBIDDEN");
    if (route === "POST /admin/site-design/image-uploads") return ticket();
    if (route === "POST /admin/site-design/images") {
      const { publicId } = sent();
      if (!arrived(publicId)) return refuse(422, "IMAGE_NOT_FOUND");
      return answer(200, { imageUrl: `https://photos.test/${publicId}.png` });
    }
    if (stale(site.version)) return true;
    const mine = {
      at: new Date().toISOString(),
      byOperator: false,
      name: "Demo Owner",
    };
    if (route === "PUT /admin/site-design/draft") {
      const body = sent() as Content;
      if ((body.sections?.length ?? 0) > 20)
        return refuse(400, "VALIDATION_FAILED");
      site.draft = body;
    } else if (route === "POST /admin/site-design/publish") {
      designs.set({
        ...designs.get(),
        content: site.draft ?? designs.get().content,
        publishedAt: mine.at,
      });
    } else return false;
    site.version += 1;
    site.lastChange = mine;
    return answer(200, managed(), tag(site.version));
  }
  if (
    route === "GET /admin/design-requests" ||
    route === "POST /admin/design-requests"
  ) {
    if (role !== "OWNER") return refuse(403, "FORBIDDEN");
    if (route.startsWith("GET"))
      return answer(200, {
        content: requests,
        page: {
          size: 20,
          number: 0,
          totalElements: requests.length,
          totalPages: 1,
        },
      });
    const note = String(sent().note ?? "").trim();
    if (!note) return refuse(400, "VALIDATION_FAILED");
    if (requests.filter((one) => one.status === "OPEN").length >= 3)
      return refuse(409, "DESIGN_REQUEST_LIMIT_REACHED");
    next += 1;
    const made: Request = {
      id: uuid(8500 + next),
      note,
      status: "OPEN",
      sentAt: new Date().toISOString(),
      sentBy: "Demo Owner",
    };
    requests = [made, ...requests];
    return answer(201, made);
  }

  const list = /^(GET|POST) \/admin\/locations\/([^/]+)\/announcements$/.exec(
    route,
  );
  if (list) {
    if (!manager) return refuse(403, "FORBIDDEN");
    const own = rows.filter((one) => one.locationId === list[2]);
    if (list[1] === "GET")
      return answer(
        200,
        [...own]
          .sort((a, b) => Number(b.priority ?? 0) - Number(a.priority ?? 0))
          .map(shown),
      );
    if (own.length >= 20) return refuse(409, "ANNOUNCEMENT_LIMIT_REACHED");
    const body = sent();
    if (!body.title?.trim() || !body.body?.trim())
      return refuse(400, "VALIDATION_FAILED");
    if (body.promoCode && body.type !== "OFFER")
      return refuse(400, "VALIDATION_FAILED");
    next += 1;
    const made: Announcement = {
      ...body,
      id: uuid(8300 + next),
      locationId: list[2],
      version: 0,
      seed: false,
    };
    rows.push(made);
    return answer(201, shown(made), tag(0));
  }
  const one =
    /^(PUT|DELETE|POST) \/admin\/locations\/([^/]+)\/announcements\/([^/]+)(\/image-uploads|\/image)?$/.exec(
      route,
    );
  if (one) {
    if (!manager) return refuse(403, "FORBIDDEN");
    const [, method, locationId, id, part] = one;
    const found = rows.find(
      (each) => each.id === id && each.locationId === locationId,
    );
    if (!found) return refuse(404, "NOT_FOUND");
    if (part === "/image-uploads") return ticket();
    if (stale(found.version)) return true;
    if (method === "DELETE") {
      rows = rows.filter((each) => each !== found);
      return answer(204);
    }
    const body = sent();
    if (part === "/image") {
      if (!arrived(body.publicId)) return refuse(422, "IMAGE_NOT_FOUND");
      found.imageUrl = `https://photos.test/${body.publicId}.png`;
    } else {
      if (body.promoCode && body.type !== "OFFER")
        return refuse(400, "VALIDATION_FAILED");
      for (const key of Object.keys(found))
        if (!["id", "locationId", "version", "seed"].includes(key))
          delete found[key];
      Object.assign(found, body);
    }
    found.version += 1;
    found.seed = false;
    return answer(200, shown(found), tag(found.version));
  }
  return false;
}
