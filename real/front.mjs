// The built site on the test website's own address, for this machine's browser only.
import https from "node:https"; import http from "node:http"; import { readFileSync } from "node:fs";
const host = "momo-staging.ozonerestro.com.np", api = `https://${host}/api/v1/locations`;
const list = await (await fetch(api)).json(); const one = await (await fetch(`${api}/${(list.content ?? list)[0].id}`)).json(); const real = one.cardPayment;
https.createServer({ key: readFileSync("k.pem"), cert: readFileSync("c.pem") }, (q, r) => {
  const h = { ...q.headers, host: "cards.localhost:3100", "accept-encoding": "identity" };
  for (const k of ["origin", "referer"]) if (h[k]) h[k] = h[k].replace(`https://${host}`, "http://cards.localhost:3100");
  const up = http.request({ host: "127.0.0.1", port: 3100, path: q.url, method: q.method, headers: h }, (a) => {
    const head = { ...a.headers }; if (head.location) head.location = head.location.replace("http://cards.localhost:3100", `https://${host}`);
    if (!/html|json|x-component/.test(head["content-type"] ?? "")) { r.writeHead(a.statusCode, head); return a.pipe(r); }
    const parts = []; a.on("data", (d) => parts.push(d)).on("end", () => { let b = Buffer.concat(parts).toString().replaceAll("pk_test_e2e", real.publishableKey).replaceAll("acct_e2e", real.stripeAccount); if (process.env.EMPTY_CSP) delete head["content-security-policy"]; delete head["content-length"]; delete head["transfer-encoding"]; r.writeHead(a.statusCode, head); r.end(b); });
  }); up.on("error", () => { r.statusCode = 502; r.end(); }); q.pipe(up);
}).listen(8443, () => console.log("front up"));
