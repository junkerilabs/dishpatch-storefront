// Builds theme-gallery/index.html from what the run left there: each theme,
// each page, one picture per width, with what the run found at the top.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const galleryDir = path.resolve("theme-gallery");
export type Finding = {
  theme: string;
  page: string;
  width: number;
  what: string;
};

const safe = (text: string) =>
  text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export default function buildGallery() {
  if (!existsSync(galleryDir)) return;
  const themes = readdirSync(galleryDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const findings: Finding[] = [];
  const sections = themes.map((theme) => {
    const dir = path.join(galleryDir, theme);
    const files = readdirSync(dir);
    for (const file of files.filter((one) => one.endsWith(".findings.json")))
      findings.push(...JSON.parse(readFileSync(path.join(dir, file), "utf8")));
    // "menu-390.jpg": the page's name, then its width.
    const pages = new Map<string, number[]>();
    for (const file of files) {
      const match = /^(.+)-(\d+)\.jpg$/.exec(file);
      if (!match) continue;
      pages.set(match[1], [...(pages.get(match[1]) ?? []), Number(match[2])]);
    }
    const rows = [...pages]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([page, widths]) =>
          `<section><h3>${safe(page)}</h3><div class="row">${widths
            .sort((a, b) => a - b)
            .map(
              (width) =>
                `<a href="${theme}/${page}-${width}.jpg"><img loading="lazy" src="${theme}/${page}-${width}.jpg" alt="${safe(`${theme} ${page} at ${width} px`)}"><span>${width} px</span></a>`,
            )
            .join("")}</div></section>`,
      )
      .join("\n");
    return `<details id="${theme}"><summary>${safe(theme)} · ${pages.size} pages</summary>${rows}</details>`;
  });
  const found = findings.length
    ? `<ul>${findings
        .map(
          (one) =>
            `<li><a href="${one.theme}/${one.page}-${one.width}.jpg">${safe(one.theme)} · ${safe(one.page)} · ${one.width} px</a>: ${safe(one.what)}</li>`,
        )
        .join("")}</ul>`
    : "<p>Nothing was found: no page overflowed, and every order went through.</p>";
  writeFileSync(
    path.join(galleryDir, "index.html"),
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Every storefront page in every theme</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;margin:0;padding:24px;background:#f6f4ef;color:#1c1917}
h1{margin:0 0 4px}h3{margin:20px 0 8px;font-size:15px}
nav{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}
nav a{padding:6px 12px;border:1px solid #d6d3d1;border-radius:6px;background:#fff;color:inherit;text-decoration:none}
details{background:#fff;border:1px solid #d6d3d1;border-radius:8px;margin:12px 0;padding:12px 16px}
summary{font-weight:700;font-size:18px;cursor:pointer;text-transform:capitalize}
.row{display:flex;gap:12px;overflow-x:auto;align-items:flex-start;padding-bottom:8px}
.row a{flex:none;color:inherit;text-decoration:none;font-size:13px;text-align:center}
.row img{display:block;height:320px;width:auto;max-width:520px;object-fit:cover;object-position:top;border:1px solid #d6d3d1;border-radius:4px;background:#eee}
</style>
<h1>Every storefront page in every theme</h1>
<p>${themes.length} themes. Built ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC. Click a picture for its full size.</p>
<h2>What the run found</h2>${found}
<nav>${themes.map((theme) => `<a href="#${theme}">${safe(theme)}</a>`).join("")}</nav>
${sections.join("\n")}
<script>addEventListener("hashchange",()=>{const d=document.getElementById(location.hash.slice(1));if(d)d.open=true});</script>
</html>`,
  );
}
