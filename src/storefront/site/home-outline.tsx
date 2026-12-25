import type { SiteConfig } from "./config";

/**
 * The home page's content in plain form: the top, then each section that is
 * switched on, in the owner's order. The section renderer (DS-20) replaces
 * this with the real sections.
 */
export function HomeOutline({
  config,
  name,
}: {
  config: SiteConfig;
  name: string;
}) {
  const { top, sections } = config.content;
  return (
    <div className="sf-wrap sf-sec grid gap-4">
      <h1 className="sf-h m-0">{top.heading ?? name}</h1>
      {top.text && <p className="m-0 max-w-[34em] text-quiet">{top.text}</p>}
      {sections
        .filter((section) => section.enabled && section.heading)
        .map((section) => (
          <section key={`${section.type}-${section.heading}`}>
            <h2 className="sf-h m-0">{section.heading}</h2>
            {section.text && <p className="m-0 text-quiet">{section.text}</p>}
          </section>
        ))}
    </div>
  );
}
