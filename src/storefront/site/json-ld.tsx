import { jsonLdText } from "./seo";

/** Data for search engines, in the page as it arrives. It draws nothing. */
export function JsonLd({ thing }: { thing: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON this server built, with every "<" escaped, so it cannot close the tag
      dangerouslySetInnerHTML={{ __html: jsonLdText(thing) }}
    />
  );
}
