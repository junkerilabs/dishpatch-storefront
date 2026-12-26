/**
 * Whole pages for when no ordinary page can be drawn: an address that is not
 * a working restaurant, a page that does not exist, or a backend that fails.
 * proxy.ts and a route handler answer with them directly, because a page
 * that has begun to stream can no longer set its status.
 */

const safe = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (one) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        one
      ] as string,
  );

function respond(status: number, html: string, headers: HeadersInit = {}) {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

const start = (title: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${safe(title)}</title>`;

/**
 * A plain page with no theme, for an address that is not a working
 * restaurant: it says nothing of whose site this is, or why.
 */
export function systemPage(
  status: number,
  title: string,
  text: string,
  options: { reference?: string; headers?: HeadersInit } = {},
) {
  const html = `${start(title)}
<style>
body{margin:0;min-height:100svh;display:grid;place-content:center;padding:24px;
font:16px/1.5 system-ui,sans-serif;color:#1c1917;background:#fafaf9}
main{max-width:28rem}
h1{font-size:1.5rem;line-height:1.25;margin:0 0 .75rem}
p{margin:0;color:#57534e}
p+p{margin-top:1rem;font-size:.875rem}
code{font:inherit;font-weight:600;color:#1c1917;overflow-wrap:anywhere}
</style>
</head>
<body><main><h1>${safe(title)}</h1><p>${safe(text)}</p>${
    options.reference
      ? `<p>If you contact us about this, give this reference: <code>${safe(options.reference)}</code></p>`
      : ""
  }</main></body>
</html>`;
  return respond(status, html, options.headers);
}

/** What a themed system page needs to know of a restaurant. */
export type SiteLook = {
  name: string;
  /** The theme's values as one CSS rule, from `themeCss`. */
  css: string;
  /** The theme's font stylesheet on this site. */
  fontsHref: string;
  /** In full form, such as +12175550100. */
  phone?: string;
  /** As a guest reads it, such as (217) 555-0100. */
  phoneLabel?: string;
};

/**
 * A page in the restaurant's theme: its name, what went wrong, its phone
 * number and a way back to the menu.
 */
export function themedSystemPage(
  status: number,
  look: SiteLook,
  page: {
    title: string;
    text: string;
    /** Shown so support can find the request. */
    reference?: string;
    /** A link to load the same address again. */
    retryHref?: string;
    headers?: HeadersInit;
  },
) {
  const tel = look.phone && /^\+?[0-9]{6,16}$/.test(look.phone);
  const html = `${start(`${page.title} · ${look.name}`)}
<link rel="stylesheet" href="${safe(look.fontsHref)}">
<style>
${look.css.replace(/<\//g, "<\\/")}
*{box-sizing:border-box}
body{margin:0;min-height:100svh;display:flex;flex-direction:column;background:var(--sf-bg);color:var(--sf-ink);
font:17px/1.55 var(--sf-font-body);-webkit-font-smoothing:antialiased}
.band{height:var(--sf-band-top-h);background:var(--sf-band-top)}
header{padding:20px clamp(20px,4.4vw,56px);border-bottom:1px solid var(--sf-line)}
.display{font-family:var(--sf-font-display);font-weight:var(--sf-display-weight);font-style:var(--sf-display-style);
font-stretch:var(--sf-display-stretch);text-transform:var(--sf-display-transform);letter-spacing:var(--sf-display-tracking);
line-height:var(--sf-display-leading)}
.logo{font-size:var(--sf-logo);color:inherit;text-decoration:none}
main{flex:1;display:grid;place-content:center;padding:clamp(32px,8vw,96px) clamp(20px,4.4vw,56px)}
.card{max-width:34rem;padding:clamp(24px,4vw,40px);border:1px solid var(--sf-line);border-radius:var(--sf-r);background:var(--sf-card)}
h1{margin:0;font-size:clamp(30px,5vw,44px)}
p{margin:14px 0 0;color:var(--sf-mut)}
.actions{display:flex;flex-wrap:wrap;gap:12px;margin-top:26px}
.btn{display:inline-flex;align-items:center;min-height:52px;padding:0 24px;border:2px solid transparent;border-radius:var(--sf-rb);
font-weight:700;text-decoration:none;text-transform:var(--sf-btn-transform);letter-spacing:var(--sf-btn-tracking)}
.btn-p{background:var(--sf-pri);color:var(--sf-on)}
.btn-o{border-color:var(--sf-ink);color:var(--sf-ink)}
.ref{font-size:14px}
code{font:inherit;font-weight:700;color:var(--sf-ink);overflow-wrap:anywhere}
a:focus-visible{outline:2px solid var(--sf-ink);outline-offset:2px}
</style>
</head>
<body>
<div class="band" aria-hidden="true"></div>
<header><a class="display logo" href="/">${safe(look.name)}</a></header>
<main><div class="card">
<h1 class="display">${safe(page.title)}</h1>
<p>${safe(page.text)}</p>
<div class="actions">
${page.retryHref ? `<a class="btn btn-p" href="${safe(page.retryHref)}">Try again</a>` : ""}
<a class="btn ${page.retryHref ? "btn-o" : "btn-p"}" href="/menu">Back to the menu</a>
${tel ? `<a class="btn btn-o" href="tel:${safe(look.phone ?? "")}">Call ${safe(look.phoneLabel ?? look.phone ?? "")}</a>` : ""}
</div>
${
  page.reference
    ? `<p class="ref">If you call us about this, give this reference: <code>${safe(page.reference)}</code></p>`
    : ""
}
</div></main>
</body>
</html>`;
  return respond(status, html, page.headers);
}

// The look of each restaurant's site, as last drawn by this server. When
// the backend stops answering, it is the only way left to know the theme
// and the phone number. It is kept in this process's memory and nowhere
// else: a server that has not drawn the site yet answers with a plain page.
const memory = "__siteLooks";
const most = 500;
type Kept = typeof globalThis & { [memory]?: Map<string, SiteLook> };
const looks = () => {
  const kept = globalThis as Kept;
  kept[memory] ??= new Map();
  return kept[memory];
};

export function rememberLook(host: string | null, look: SiteLook) {
  if (!host) return;
  const all = looks();
  all.delete(host);
  all.set(host, look);
  // The oldest goes first, so a flood of made-up hosts cannot fill memory.
  if (all.size > most) all.delete(all.keys().next().value as string);
}

export const recalledLook = (host: string | null) =>
  host ? looks().get(host) : undefined;

/** The three pages a guest may meet, in the theme when it is known. */
export function notFoundPage(look: SiteLook | undefined) {
  const title = "We can’t find that page";
  const text =
    "The address may be mistyped, or the page may have moved. The menu is a good place to start again.";
  return look
    ? themedSystemPage(404, look, { title, text })
    : systemPage(404, title, text);
}

export function errorPage(
  look: SiteLook | undefined,
  reference: string | undefined,
  retryHref: string,
) {
  const title = "Something went wrong";
  const text =
    "This is a problem on our side, not with anything you did. Please try again in a moment.";
  return look
    ? themedSystemPage(500, look, { title, text, reference, retryHref })
    : systemPage(500, title, text, { reference });
}

export function notAnsweringPage(
  look: SiteLook | undefined,
  retryHref: string,
) {
  const title = "Online ordering is not answering right now";
  const text = look?.phone
    ? "We cannot take orders online at the moment. Please try again in a few minutes, or call us to order."
    : "We cannot take orders online at the moment. Please try again in a few minutes.";
  const headers = { "Retry-After": "60" };
  return look
    ? themedSystemPage(503, look, { title, text, retryHref, headers })
    : systemPage(503, title, text, { headers });
}
