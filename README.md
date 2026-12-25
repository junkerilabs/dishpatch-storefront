# Dishpatch storefront

The website a restaurant's guests order from, and the admin its owner and staff
use under `/admin` on the same site. One deploy serves every restaurant.

The backend is `junkerilabs/dishpatch`. This project only reads its API.

## Run it

Node 26.15.1 and the npm that comes with it (11.21.3) are required. npm refuses
to install on any other version.

```sh
nvm install
npm ci
API_ORIGIN=http://localhost:8080 npm run dev
```

`API_ORIGIN` is the backend's address. `npm start` also needs
`TRUSTED_PROXY_HOPS` (see below). Open `http://demo.localhost:3000` for the
storefront and `http://demo.localhost:3000/admin` for the admin. The part of the
address before `.localhost` names the restaurant.

## How a request finds its restaurant

One deploy serves every restaurant. Nothing about a restaurant is set at build
time.

- `src/proxy.ts` runs before every page. It asks the backend for the
  restaurant at the request's `Host`. An unknown address answers 404 and a
  suspended restaurant answers 403, each with its own short page.
- The browser calls `/api/v1/...` on the restaurant's own domain, and
  `src/app/api/v1/[...path]/route.ts` passes the call to the backend. The
  refresh cookie then belongs to the restaurant's site.
- `name.localhost` names the restaurant by its slug (`X-Tenant`). Any other
  address is sent as `X-Forwarded-Host`, and the backend looks it up in its
  verified domains.

**The backend must trust this server.** It reads `X-Forwarded-Host` and
`X-Forwarded-For` only from addresses in its `TRUSTED_PROXIES` setting
(default: this computer only). Where the two run on different machines, add
this server's address there. Without it every restaurant on its own domain
answers 404, and the backend counts all guests as one address for its rate
limits.

**This server must be told what stands in front of it.** A caller can write
anything in `X-Forwarded-For`. `TRUSTED_PROXY_HOPS` is the number of our own
proxies in front of this server that each add the caller's address to that
header: 1 for a single load balancer, 2 for a CDN and a load balancer, 0 for
none. Only the entry that many places from the end is passed to the backend.
With 0, no address is passed on. Without `API_ORIGIN` and
`TRUSTED_PROXY_HOPS`, a production server answers 500 to every request and
logs which one is missing.

## Check it

```sh
npm run check
```

This runs, in order: the generated API client against the OpenAPI file, Biome,
the TypeScript type check, the unit and component tests, the production build,
the production server over HTTP, and `npm audit`. It stops at the first failure.

```sh
npm run check:browser
```

This downloads Playwright's Chromium and runs the storefront and the admin in it
at desktop and phone size, with accessibility checks and screenshots
(`npx playwright show-report`).

## What is where

- `src/storefront`: the storefront's sections and themes.
- `src/admin`: the admin. It loads no theme code, and a guest's page loads no
  admin code.
- `src/api`: the one API client both parts share. `src/api/generated` is written
  by Orval (`npm run api:generate`) from `openapi/dishpatch.json`. Do not edit it.
  `npm run api:refresh` fetches the backend's current file and regenerates.
  Components never call `fetch`; a lint rule refuses it outside `src/api/http.ts`.
- `src/components/ui`: shadcn/ui components on Base UI.
- `src/app`: routes only. `(storefront)` and `admin` each have their own layout.
- `e2e`: browser tests, and `mock-api.ts`, a stand-in backend for them.

## Things to know

- **Next.js editor hints do not work with TypeScript 7.** The `next` plugin in
  `tsconfig.json` does not load in the editor. `npm run typecheck` and
  `npm run build` do check types.
- **Do not run `shadcn add select`.** `src/components/ui/select.tsx` has two
  fixes a fresh copy undoes: the list can render inside the page's main area
  (`container`), and the arrow sits inside the select's own icon part.
  `select.test.tsx` fails if either is lost.
- **After `shadcn add chart`, run `npm install recharts@3.11.3`.** The shadcn
  CLI sets Recharts back to 3.8.0.
- `orval.config.ts` gives 102 response headers the type the API file leaves out.
  Remove that once the backend's file has them.
- `.npmrc`: exact versions only, and a peer or Node version conflict stops the
  install.
- `package.json` `allowScripts`: esbuild's install script is not allowed to run.
  Nothing here needs it.
- `biome.json`: ten rules are off for `src/components/ui` only, because shadcn's
  own code breaks them. The generated client is not linted.
