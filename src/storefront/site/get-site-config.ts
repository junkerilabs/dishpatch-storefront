import { connection } from "next/server";
import { cache } from "react";
import {
  getSiteDesign,
  previewSiteDesign,
} from "@/api/generated/endpoints/site-design-controller/site-design-controller";
import { ApiProblem } from "@/api/http";
import { defaultSiteConfig, readSiteDesign, type SiteConfig } from "./config";

const report = (where: string) => (problem: string) =>
  console.warn(`Site design (${where}): ${problem}`);

/**
 * How this restaurant's site looks and what it shows. This is the only place
 * that knows the design comes from the backend's published copy. The backend
 * is asked on every request, so a published change shows without a deploy.
 */
export const getSiteConfig = cache(async (): Promise<SiteConfig> => {
  // Wait for a real request. While Next.js prepares a page ahead of time it
  // stops every backend call, and that must not be mistaken for a failure
  // and answered with the default design.
  await connection();
  try {
    return readSiteDesign((await getSiteDesign()).data, report("published"));
  } catch (error) {
    // The restaurant can still take orders on the default design.
    report("published")(`could not be loaded, using the default: ${error}`);
    return defaultSiteConfig;
  }
});

/** A preview token is URL-safe text. Anything else never reaches the backend. */
const previewToken = /^[A-Za-z0-9_-]{16,256}$/;

/**
 * The design behind a private preview link, or "ended" once the link is an
 * hour old, wrong, or another restaurant's. Never cached.
 */
export async function getSitePreview(
  token: string,
): Promise<SiteConfig | "ended"> {
  if (!previewToken.test(token)) return "ended";
  await connection();
  try {
    const { data } = await previewSiteDesign(token, { cache: "no-store" });
    return readSiteDesign(data, report("preview"));
  } catch (error) {
    if (error instanceof ApiProblem && error.status === 404) return "ended";
    throw error;
  }
}
