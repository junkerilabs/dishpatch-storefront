import { poweredBy } from "@/lib/platform";
import type { FooterProps, HeaderProps, SectionProps, TopProps } from "./types";

// The plainest working version of each part. The registry starts with these,
// and each option's own story replaces its entry with the designed one.

export function PlainHeader({ site }: HeaderProps) {
  return (
    <header className="sf-wrap flex items-center justify-between gap-4 py-4">
      <a className="sf-h sf-logo" href="/">
        {site.name}
      </a>
      <a className="sf-btn sf-btn-p" href="/menu">
        Order online
      </a>
    </header>
  );
}

export function PlainTop({ site, Header }: TopProps) {
  const { top } = site.config.content;
  return (
    <>
      <Header site={site} />
      <section className="sf-wrap sf-sec grid gap-4">
        <h1 className="sf-h m-0">{top.heading ?? site.name}</h1>
        {top.text && <p className="m-0 max-w-[34em] text-quiet">{top.text}</p>}
      </section>
    </>
  );
}

export function PlainFooter({ site }: FooterProps) {
  return (
    <footer className="sf-wrap border-line border-t py-10">
      <p className="m-0 text-[14px] opacity-75">
        © {site.name} · {poweredBy}
      </p>
    </footer>
  );
}

export function PlainSection({ section }: SectionProps) {
  if (!section.heading && !section.text) return null;
  return (
    <section className="sf-wrap sf-sec grid gap-3">
      {section.heading && <h2 className="sf-h m-0">{section.heading}</h2>}
      {section.text && (
        <p className="m-0 max-w-[34em] text-quiet">{section.text}</p>
      )}
    </section>
  );
}
