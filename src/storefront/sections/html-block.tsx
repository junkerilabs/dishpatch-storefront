import type { SectionProps } from "./types";

/**
 * An operator's own HTML, as one more home page section. Only a block the
 * design itself carries is drawn: the backend cleaned that HTML before saving
 * it (no scripts, forms or event attributes), and it is not cleaned or
 * changed again here. A section that names a block the design does not hold
 * is left off the page.
 */
export function HtmlBlockSection({ section, site }: SectionProps) {
  const block = site.config.htmlBlocks?.find(
    (one) => one.id === section.blockId,
  );
  if (!block || block.html.trim() === "") return null;
  return (
    <section className="sf-sec" data-html-block={block.width}>
      <div
        className={`sf-html ${block.width === "EDGE_TO_EDGE" ? "" : "sf-wrap"}`}
        // biome-ignore lint/security/noDangerouslySetInnerHtml: cleaned by the backend, and only ever the design's own block
        dangerouslySetInnerHTML={{ __html: block.html }}
      />
    </section>
  );
}
