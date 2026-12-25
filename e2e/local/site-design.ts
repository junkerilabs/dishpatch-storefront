import { type APIRequestContext, expect } from "@playwright/test";
import { asOwner } from "./backend";

/**
 * The demo restaurant's home page content. Saved through the backend, as the
 * admin's Website screen will do it, so the site reads a real published
 * design. Menu items and pictures are added by the stories that draw them.
 */
export const demoContent = {
  top: {
    heading: "Home cooking, ready when you are",
    text: "Order ahead for pickup from Demo Kitchen.",
    imageUrls: [],
  },
  sections: [
    {
      type: "MOVING_STRIP",
      enabled: true,
      items: [{ title: "Made to order" }, { title: "Pickup in 15 minutes" }],
    },
    {
      type: "STORY",
      enabled: true,
      heading: "A kitchen that cooks for its neighbours",
      text: "Demo Kitchen is the sample restaurant every Dishpatch feature is tried on first.",
    },
    {
      type: "QUESTIONS",
      enabled: true,
      heading: "Good to know",
      items: [
        { title: "Do you deliver?", text: "Pickup only for now." },
        { title: "Can I order ahead?", text: "Yes, up to a week ahead." },
      ],
    },
    { type: "REWARDS", enabled: false },
  ],
};

type Managed = { draft: unknown; published: unknown };

/** Saves `content` as the draft. Returns the headers and the new ETag. */
export async function saveDraft(request: APIRequestContext, content: object) {
  const headers = await asOwner(request);
  const now = await request.get("/api/v1/admin/site-design", { headers });
  expect(now.status(), await now.text()).toBe(200);
  const saved = await request.put("/api/v1/admin/site-design/draft", {
    headers: { ...headers, "If-Match": now.headers().etag ?? "" },
    data: content,
  });
  expect(saved.status(), await saved.text()).toBe(200);
  return { headers, etag: saved.headers().etag ?? "" };
}

/** Saves and publishes `content`, unless it is already what guests see. */
export async function publishDesign(
  request: APIRequestContext,
  content: object,
) {
  const owner = await asOwner(request);
  const now = await request.get("/api/v1/admin/site-design", {
    headers: owner,
  });
  const managed: Managed = await now.json();
  const { headers, etag } = await saveDraft(request, content);
  const after: Managed = await (
    await request.get("/api/v1/admin/site-design", { headers })
  ).json();
  if (JSON.stringify(after.draft) === JSON.stringify(managed.published)) return;
  const published = await request.post("/api/v1/admin/site-design/publish", {
    headers: { ...headers, "If-Match": etag },
  });
  expect(published.status(), await published.text()).toBe(200);
}

/** A private link to the current draft. It works for an hour. */
export async function previewLink(request: APIRequestContext) {
  const headers = await asOwner(request);
  const made = await request.post("/api/v1/admin/site-design/preview-links", {
    headers,
  });
  expect(made.status(), await made.text()).toBe(201);
  return `/preview/${(await made.json()).token}`;
}
