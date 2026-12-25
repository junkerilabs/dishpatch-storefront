import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isThemeName, loadTheme, themeNames } from "@/storefront/theme";
import { contrast, shownTextPairs } from "@/storefront/theme/contrast";
import { themeVariables } from "@/storefront/theme/css";

const roles = [
  ["bg", "Page background"],
  ["alt", "Band background"],
  ["card", "Cards and sheets"],
  ["ink", "Text"],
  ["mut", "Quiet text"],
  ["pri", "Main colour"],
  ["on", "Text on the main colour"],
  ["acc", "Second colour"],
  ["onacc", "Text on the second colour"],
  ["line", "Lines and borders"],
  ["slot", "Photo placeholder"],
] as const;

const radii = [
  ["--sf-r", "Cards and panels"],
  ["--sf-rb", "Buttons and inputs"],
  ["--sf-rc", "Dish photos"],
  ["--sf-rh", "Top photo"],
  ["--sf-rg", "Gallery"],
  ["--sf-rs", "Dish spotlight"],
  ["--sf-plus-r", "Add button"],
] as const;

const spacing = [
  ["Page side padding", "clamp(20px, 4.4cqi, 56px)"],
  ["Section top and bottom", "clamp(32px, 4.6cqi, 64px)"],
] as const;

export default async function TokensPage({
  params,
}: {
  params: Promise<{ theme: string }>;
}) {
  const name = (await params).theme.toUpperCase();
  if (!isThemeName(name)) notFound();
  const theme = await loadTheme(name);
  const palette = theme[theme.mode];
  const { variables } = themeVariables(theme);

  return (
    <>
      <div className="sf-band-top" data-testid="band-top" />
      <main className="sf-wrap sf-sec grid gap-14">
        <header className="grid gap-4">
          <p className="sf-eb text-brand">Theme tokens</p>
          <h1 className="sf-h m-0">
            {theme.name}, <em>every value</em>
          </h1>
          <nav aria-label="Themes" className="flex flex-wrap gap-4">
            {themeNames.map((other) => (
              <a
                key={other}
                href={`/theme-tokens/${other.toLowerCase()}`}
                aria-current={other === name ? "page" : undefined}
                className="font-semibold aria-[current]:underline"
              >
                {other.charAt(0) + other.slice(1).toLowerCase()}
              </a>
            ))}
          </nav>
        </header>

        <section aria-labelledby="colours" className="grid gap-5">
          <h2 id="colours" className="sf-h m-0">
            Colour roles
          </h2>
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4 p-0">
            {roles.map(([role, label]) => (
              <li
                key={role}
                className="overflow-hidden rounded-panel border border-line bg-card"
              >
                <div
                  className="h-20 border-line border-b"
                  style={{ background: `var(--sf-${role})` }}
                />
                <div className="p-3 text-[15px]">
                  <strong className="block">{label}</strong>
                  <code data-role={role}>{palette[role]}</code>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="contrast" className="grid gap-5">
          <h2 id="contrast" className="sf-h m-0">
            Text contrast
          </h2>
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3 p-0">
            {shownTextPairs(palette).map(([pair, text, on]) => (
              <li
                key={pair}
                className="rounded-button border border-line px-4 py-3 font-semibold"
                style={{ color: text, background: on }}
              >
                {pair}: {contrast(text, on).toFixed(1)} to 1
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="type" className="grid gap-5">
          <h2 id="type" className="sf-h m-0">
            Type
          </h2>
          <p className="sf-h m-0 text-(length:--sf-h1)">
            Heading one, <em>stressed</em>
          </p>
          <p className="sf-h m-0 text-(length:--sf-h2)">Heading two</p>
          <p className="sf-h sf-logo m-0">Logo size</p>
          <p className="sf-eb text-brand">Small capital line</p>
          <p className="m-0 max-w-[34em]">
            Body text at 17 pixels with a line height of 1.5, in the theme's
            body font.{" "}
            <span className="text-quiet">
              Quiet text sits beside it for descriptions and labels.
            </span>
          </p>
          <dl className="m-0 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-[15px]">
            {(
              [
                "--sf-font-display",
                "--sf-font-body",
                "--sf-h1",
                "--sf-h2",
                "--sf-logo",
                "--sf-display-weight",
                "--sf-display-tracking",
                "--sf-display-leading",
              ] as const
            ).map((token) => (
              <div key={token} className="contents">
                <dt className="font-semibold">{token}</dt>
                <dd className="m-0" data-token={token}>
                  <code>{variables[token]}</code>
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="shape" className="grid gap-5">
          <h2 id="shape" className="sf-h m-0">
            Radius and spacing
          </h2>
          <ul className="m-0 flex list-none flex-wrap gap-4 p-0">
            {radii.map(([token, label]) => (
              <li key={token} className="grid w-36 gap-2 text-[15px]">
                <div
                  className="h-24 border-2 border-ink bg-band"
                  style={{ borderRadius: `var(${token})` }}
                />
                <strong>{label}</strong>
                <code data-token={token}>{variables[token]}</code>
              </li>
            ))}
          </ul>
          <dl className="m-0 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-[15px]">
            {spacing.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="font-semibold">{label}</dt>
                <dd className="m-0">
                  <code>{value}</code>
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="buttons" className="grid gap-5">
          <h2 id="buttons" className="sf-h m-0">
            Buttons and cards
          </h2>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" className="sf-btn sf-btn-p">
              Main button
            </button>
            <button type="button" className="sf-btn sf-btn-o">
              Outline button
            </button>
            <button type="button" className="sf-plus" aria-label="Add">
              +
            </button>
            <span className="sf-open">Open now</span>
          </div>
          <div className="flex flex-wrap gap-4">
            <article className="grid w-64 gap-2 rounded-panel border border-line bg-card p-4">
              <div className="sf-slot aspect-[4/3] rounded-picture">Photo</div>
              <h3 className="m-0 font-bold text-[18px]">A card</h3>
              <p className="m-0 text-[15px] text-quiet">
                Card colour, a hairline and the panel radius.
              </p>
            </article>
            <div className="grid w-64 content-center gap-2 rounded-panel bg-brand p-6 text-on-brand">
              <p className="sf-eb">On the main colour</p>
              <p className="sf-h m-0 text-[28px]">An offer</p>
            </div>
            <div className="grid w-64 content-center gap-2 rounded-panel bg-second p-6 text-on-second">
              <p className="sf-eb">On the second colour</p>
              <p className="sf-h m-0 text-[28px]">A badge</p>
            </div>
          </div>
        </section>

        <section aria-labelledby="forms" className="grid gap-5">
          <h2 id="forms" className="sf-h m-0">
            Shared form parts
          </h2>
          <div className="grid max-w-sm gap-3">
            <Label htmlFor="sample">A field</Label>
            <Input id="sample" placeholder="Follows the theme" />
            <Button>A shared button</Button>
          </div>
        </section>

        <section aria-labelledby="photo" className="grid gap-5">
          <h2 id="photo" className="sf-h m-0">
            Behind and over the top photo
          </h2>
          <div
            className="relative grid h-56 items-end overflow-hidden rounded-hero p-6 text-white"
            style={{ background: "var(--sf-hero-grad)" }}
          >
            <div
              aria-hidden="true"
              className="absolute inset-0"
              style={{ background: "var(--sf-scrim)" }}
            />
            <h3 className="sf-h sf-on-photo relative m-0 text-[32px]">
              White text over the scrim,{" "}
              <em className="not-italic" data-testid="photo-em">
                stressed
              </em>
            </h3>
          </div>
        </section>
      </main>
      <div className="sf-band-bottom" data-testid="band-bottom" />
    </>
  );
}
