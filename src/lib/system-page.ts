/**
 * A whole page for an address that is not a working restaurant. proxy.ts
 * answers with it directly, because a rewrite to a page cannot set the status
 * and no restaurant's layout or theme applies here.
 */
export function systemPage(status: number, title: string, text: string) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${title}</title>
<style>
body{margin:0;min-height:100svh;display:grid;place-content:center;padding:24px;
font:16px/1.5 system-ui,sans-serif;color:#1c1917;background:#fafaf9}
main{max-width:28rem}
h1{font-size:1.5rem;line-height:1.25;margin:0 0 .75rem}
p{margin:0;color:#57534e}
</style>
</head>
<body><main><h1>${title}</h1><p>${text}</p></main></body>
</html>`;
  return new Response(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
